import {
  communauteReponseSchema,
  ficheCommuneSchema,
  mesTerritoiresSchema,
  moiReponseSchema,
  notificationsReponseSchema,
} from '@france-tycoon/shared';
import { describe, expect, it } from 'vitest';
import { appDeTest, baseDeTest, connecter } from '../../outils-test/base.ts';
import { insererCommunes, relier } from '../../outils-test/communes.ts';

// A - B - C - D en ligne, E à côté de D, F toute seule.
const CODES = ['42001', '42002', '42003', '42004', '42005', '42006'];

async function partie() {
  const db = baseDeTest();
  insererCommunes(
    db,
    CODES.map((insee, i) => ({ insee, nom: `Commune ${'ABCDEF'[i]}`, population: insee === '42003' ? 5_000 : 500 })),
  );
  relier(db, [
    ['42001', '42002'],
    ['42002', '42003'],
    ['42003', '42004'],
    ['42004', '42005'],
  ]);
  const app = appDeTest(db);
  const alice = await connecter(app, 'Alice');
  const bruno = await connecter(app, 'Bruno');
  const donner = (insees: string[], id: number) =>
    db
      .prepare(
        'UPDATE territories SET owner_id = ?, acquired_at = 1 WHERE insee_code IN (SELECT value FROM json_each(?))',
      )
      .run(id, JSON.stringify(insees));
  const creer = (insees: string[], cookie = alice.cookie) =>
    app.inject({ method: 'POST', url: '/api/v1/me/communities', headers: { cookie }, payload: { insees } });
  const lire = async (url: string, cookie = alice.cookie) =>
    (await app.inject({ method: 'GET', url: `/api/v1${url}`, headers: { cookie } })).json();
  return { db, app, alice, bruno, donner, creer, lire };
}

describe('communautés de communes', () => {
  it('regroupe 4 communes qui se touchent : 2 places au lieu de 4, on peut racheter', async () => {
    const { app, alice, donner, creer, lire } = await partie();
    donner(['42001', '42002', '42003', '42004'], alice.id);

    const reponse = await creer(['42004', '42002', '42001', '42003']);

    expect(reponse.statusCode).toBe(201);
    expect(communauteReponseSchema.parse(reponse.json()).community).toMatchObject({
      name: 'Communauté de communes de Commune C', // la plus peuplée
      members: ['42001', '42002', '42003', '42004'],
    });
    expect(moiReponseSchema.parse(await lire('/me')).territories).toEqual({ owned: 4, places: 2, max: 4 });
    const mes = mesTerritoiresSchema.parse(await lire('/me/territories'));
    expect(mes.places).toBe(2);
    expect(mes.territories.every((t) => t.community?.name === 'Communauté de communes de Commune C')).toBe(true);
    expect(mes.territories.find((t) => t.insee === '42002')?.neighbors).toEqual(['42001', '42003']);
    expect(ficheCommuneSchema.parse(await lire('/territories/42001')).community?.name).toMatch(/Commune C$/);

    const achat = await app.inject({
      method: 'POST',
      url: '/api/v1/territories/42006/buy',
      headers: { cookie: alice.cookie },
    });
    expect(achat.statusCode).toBe(200); // 5 communes, 3 places sur 4
  });

  it('refuse un groupe qui ne forme pas un seul bloc, une commune d’un autre ou déjà regroupée', async () => {
    const { alice, bruno, donner, creer } = await partie();
    donner(['42001', '42002', '42004', '42005', '42006'], alice.id);
    donner(['42003'], bruno.id);

    const trou = await creer(['42001', '42002', '42004', '42005']); // C manque : deux morceaux
    expect(trou.statusCode).toBe(409);
    expect(trou.json().error.code).toBe('COMMUNITY_INVALID');
    expect((await creer(['42001', '42002', '42003', '42004'])).json().error.code).toBe('FORBIDDEN');
    expect((await creer(['42001', '42002', '42004'])).statusCode).toBe(400);
    expect((await creer(['42001', '42001', '42002', '42004'])).json().error.code).toBe('COMMUNITY_INVALID');
  });

  it('se dissout sur demande : les communes restent, les places reviennent', async () => {
    const { app, alice, bruno, donner, creer, lire } = await partie();
    donner(['42001', '42002', '42003', '42004'], alice.id);
    const { community } = communauteReponseSchema.parse((await creer(['42001', '42002', '42003', '42004'])).json());
    const dissoudre = (cookie: string) =>
      app.inject({ method: 'DELETE', url: `/api/v1/me/communities/${community.id}`, headers: { cookie } });

    expect((await dissoudre(bruno.cookie)).statusCode).toBe(404);
    expect((await dissoudre(alice.cookie)).statusCode).toBe(204);
    expect(moiReponseSchema.parse(await lire('/me')).territories).toEqual({ owned: 4, places: 4, max: 4 });
    expect((await creer(['42001', '42002', '42003', '42004'])).statusCode).toBe(201); // on peut la refaire
  });

  it('une commune qui part (vente, OPA…) dissout la communauté, avec un message', async () => {
    const { db, app, alice, bruno, donner, creer, lire } = await partie();
    donner(['42001', '42002', '42003', '42004'], alice.id);
    await creer(['42001', '42002', '42003', '42004']);

    const vente = await app.inject({
      method: 'POST',
      url: '/api/v1/territories/42002/sell',
      headers: { cookie: alice.cookie },
    });

    expect(vente.statusCode).toBe(200);
    expect(db.prepare('SELECT count(*) FROM communities').pluck().get()).toBe(0);
    expect(db.prepare('SELECT count(*) FROM territories WHERE community_id IS NOT NULL').pluck().get()).toBe(0);
    const { notifications } = notificationsReponseSchema.parse(await lire('/me/notifications'));
    expect(notifications[0]).toMatchObject({
      kind: 'community_dissolved',
      payload: { name: 'Communauté de communes de Commune C', territoryName: 'Commune B' },
    });

    // Même chose quand une autre route change le propriétaire (OPA réussie, rachat, admin) : c'est la base qui s'en charge.
    donner(['42002'], alice.id);
    await creer(['42001', '42002', '42003', '42004']);
    donner(['42004'], bruno.id);
    expect(db.prepare('SELECT count(*) FROM communities').pluck().get()).toBe(0);
  });
});
