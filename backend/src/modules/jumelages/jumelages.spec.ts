import {
  ficheCommuneSchema,
  jumelageReponseSchema,
  moiReponseSchema,
  notificationsReponseSchema,
} from '@france-tycoon/shared';
import { describe, expect, it } from 'vitest';
import { appDeTest, baseDeTest, connecter } from '../../outils-test/base.ts';
import { insererCommunes } from '../../outils-test/communes.ts';

// A et C à Alice, B à Bruno, D libre.
async function partie() {
  const db = baseDeTest();
  insererCommunes(
    db,
    ['43001', '43002', '43003', '43004'].map((insee, i) => ({ insee, nom: `Commune ${'ABCD'[i]}`, population: 800 })),
  );
  const app = appDeTest(db);
  const alice = await connecter(app, 'Alice');
  const bruno = await connecter(app, 'Bruno');
  const chloe = await connecter(app, 'Chloé');
  const donner = (insee: string, id: number | null) =>
    db.prepare('UPDATE territories SET owner_id = ?, acquired_at = 1 WHERE insee_code = ?').run(id, insee);
  donner('43001', alice.id);
  donner('43003', alice.id);
  donner('43002', bruno.id);
  const proposer = (from: string, to: string, cookie = alice.cookie) =>
    app.inject({ method: 'POST', url: '/api/v1/twinnings', headers: { cookie }, payload: { from, to } });
  const accepter = (id: number, cookie = bruno.cookie) =>
    app.inject({ method: 'POST', url: `/api/v1/twinnings/${id}/accept`, headers: { cookie } });
  const terminer = (id: number, cookie: string) =>
    app.inject({ method: 'DELETE', url: `/api/v1/twinnings/${id}`, headers: { cookie } });
  const lire = async (url: string, cookie = alice.cookie) =>
    (await app.inject({ method: 'GET', url: `/api/v1${url}`, headers: { cookie } })).json();
  const fiche = async (insee: string, cookie = alice.cookie) =>
    ficheCommuneSchema.parse(await lire(`/territories/${insee}`, cookie));
  const revenu = async (cookie: string) => moiReponseSchema.parse(await lire('/me', cookie)).incomePerHour;
  const messages = async (cookie: string) =>
    notificationsReponseSchema.parse(await lire('/me/notifications', cookie)).notifications;
  return { db, alice, bruno, chloe, donner, proposer, accepter, terminer, fiche, revenu, messages };
}

describe('jumelages', () => {
  it('proposé, accepté : +10 % de revenu pour les deux communes, puis rompu', async () => {
    const { alice, bruno, proposer, accepter, terminer, fiche, revenu, messages } = await partie();
    const avant = { alice: await revenu(alice.cookie), bruno: await revenu(bruno.cookie) };

    const envoi = await proposer('43001', '43002');
    expect(envoi.statusCode).toBe(201);
    const { id } = jumelageReponseSchema.parse(envoi.json());
    expect((await messages(bruno.cookie))[0]).toMatchObject({
      kind: 'twinning',
      payload: { event: 'proposed', insee: '43002', otherName: 'Commune A', pseudo: 'Alice' },
    });
    expect((await fiche('43002', bruno.cookie)).twinning).toMatchObject({ status: 'proposed', incoming: true });
    expect((await fiche('43001')).twinning).toMatchObject({ status: 'proposed', incoming: false });
    expect((await fiche('43002')).twinning).toBeNull(); // une proposition ne se voit que de ses propriétaires
    expect(await revenu(alice.cookie)).toBe(avant.alice);

    expect((await accepter(id, alice.cookie)).statusCode).toBe(409); // c'est Bruno qui accepte
    expect((await accepter(id)).json()).toEqual({ id, status: 'active', pct: 10 });
    expect((await messages(alice.cookie))[0]?.payload).toMatchObject({ event: 'accepted', pseudo: 'Bruno' });
    expect((await fiche('43002')).twinning).toMatchObject({
      status: 'active',
      pct: 10,
      partner: { insee: '43001', name: 'Commune A', pseudo: 'Alice' },
      distanceKm: 0,
    });
    expect(await revenu(alice.cookie)).toBeGreaterThan(avant.alice);
    expect(await revenu(bruno.cookie)).toBeGreaterThan(avant.bruno);

    expect((await terminer(id, bruno.cookie)).statusCode).toBe(204);
    expect((await messages(alice.cookie))[0]?.payload).toMatchObject({ event: 'ended', pseudo: 'Bruno' });
    expect((await fiche('43001')).twinning).toBeNull();
    expect(await revenu(alice.cookie)).toBe(avant.alice);
    expect(await revenu(bruno.cookie)).toBe(avant.bruno);
  });

  it('refuse ses propres communes, une commune libre, celle d’un autre, une commune déjà jumelée', async () => {
    const { chloe, bruno, proposer, terminer, messages } = await partie();
    const code = async (r: Awaited<ReturnType<typeof proposer>>) => r.json().error.code;

    expect(await code(await proposer('43001', '43003'))).toBe('TWINNING_INVALID'); // mes deux communes
    expect(await code(await proposer('43001', '43004'))).toBe('TWINNING_INVALID'); // libre
    expect(await code(await proposer('43002', '43001'))).toBe('FORBIDDEN'); // pas à moi
    expect(await code(await proposer('43001', '99999'))).toBe('TERRITORY_NOT_FOUND');

    const { id } = (await proposer('43001', '43002')).json();
    expect(await code(await proposer('43003', '43002'))).toBe('TWINNING_INVALID'); // B a déjà une proposition
    expect((await terminer(id, chloe.cookie)).statusCode).toBe(404);

    // Bruno refuse : Alice le sait, et B peut de nouveau être jumelée.
    expect((await terminer(id, bruno.cookie)).statusCode).toBe(204);
    expect((await messages(chloe.cookie)).some((n) => n.kind === 'twinning')).toBe(false);
    expect((await proposer('43003', '43002')).statusCode).toBe(201);
  });

  it('tient à la commune : vendue puis rachetée, le jumelage reste et le nouveau propriétaire est prévenu', async () => {
    const { db, alice, bruno, chloe, donner, proposer, accepter, fiche, revenu, messages } = await partie();
    const { id } = (await proposer('43001', '43002')).json();
    await accepter(id);
    const bonusBruno = await revenu(bruno.cookie);

    // Alice perd A (vente à l'État, OPA…) : le jumelage reste, Bruno garde son bonus.
    donner('43001', null);
    expect(await revenu(bruno.cookie)).toBe(bonusBruno);
    expect((await fiche('43002', bruno.cookie)).twinning?.partner).toEqual({
      insee: '43001',
      name: 'Commune A',
      pseudo: null,
    });

    // Chloé rachète A : un message lui propose de garder ou de rompre.
    donner('43001', chloe.id);
    expect((await messages(chloe.cookie))[0]).toMatchObject({
      kind: 'twinning',
      payload: { event: 'inherited', insee: '43001', otherName: 'Commune B', pseudo: 'Bruno' },
    });
    expect((await fiche('43001', chloe.cookie)).twinning).toMatchObject({ status: 'active', id });
    expect(
      db.prepare('SELECT count(*) FROM notifications WHERE user_id = ? AND kind = ?').pluck().get(alice.id, 'twinning'),
    ).toBe(1); // seulement « accepté »
  });

  it('plus les communes sont loin, plus le bonus monte : +20 % au-delà de 500 km', async () => {
    const { db, bruno, donner, proposer, accepter, fiche, messages } = await partie();
    insererCommunes(db, [{ insee: '43005', nom: 'Commune E', carre: [-4.55, 48.35, 0.1] }]); // vers Brest
    donner('43005', bruno.id);

    const envoi = (await proposer('43001', '43005')).json();

    expect(envoi).toMatchObject({ status: 'proposed', pct: 20 });
    expect((await messages(bruno.cookie))[0]?.payload).toMatchObject({ event: 'proposed', pct: 20 });
    await accepter(envoi.id);
    const j = (await fiche('43005', bruno.cookie)).twinning;
    expect(j?.pct).toBe(20);
    expect(j?.distanceKm).toBeGreaterThan(500);
  });

  it('une proposition en attente s’annule quand une des communes change de propriétaire', async () => {
    const { db, chloe, donner, proposer, accepter } = await partie();
    const { id } = (await proposer('43001', '43002')).json();

    donner('43002', chloe.id);

    expect(db.prepare('SELECT status FROM territory_twinnings WHERE id = ?').pluck().get(id)).toBe('ended');
    expect((await accepter(id, chloe.cookie)).statusCode).toBe(404);
  });
});
