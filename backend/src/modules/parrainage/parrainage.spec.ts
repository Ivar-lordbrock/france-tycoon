import {
  moiReponseSchema,
  notificationsReponseSchema,
  PARRAINAGE_DELAI_S,
  parrainageReponseSchema,
} from '@france-tycoon/shared';
import { describe, expect, it } from 'vitest';
import { appDeTest, baseDeTest, connecter } from '../../outils-test/base.ts';
import { insererCommunes } from '../../outils-test/communes.ts';

async function partie() {
  const db = baseDeTest();
  insererCommunes(
    db,
    ['44001', '44002', '44003', '44004'].map((insee) => ({ insee, nom: `Commune ${insee}`, valeur: 10_000 })),
  );
  const app = appDeTest(db);
  const alice = await connecter(app, 'Alice');
  const bruno = await connecter(app, 'Bruno');
  const choisir = (pseudo: string, cookie = bruno.cookie) =>
    app.inject({ method: 'POST', url: '/api/v1/me/referral', headers: { cookie }, payload: { pseudo } });
  const lire = async (url: string, cookie: string) =>
    (await app.inject({ method: 'GET', url: `/api/v1${url}`, headers: { cookie } })).json();
  const acheter = (insee: string, verbe: 'buy' | 'sell' = 'buy') =>
    app.inject({ method: 'POST', url: `/api/v1/territories/${insee}/${verbe}`, headers: { cookie: bruno.cookie } });
  const gemmes = async (cookie: string) => moiReponseSchema.parse(await lire('/me', cookie)).wallet.gems;
  return { db, app, alice, bruno, choisir, lire, acheter, gemmes };
}

describe('parrainage', () => {
  it('Bruno choisit Alice ; à sa 3e commune, 50 gemmes chacun, une seule fois', async () => {
    const { alice, bruno, choisir, lire, acheter, gemmes } = await partie();
    const avant = { alice: await gemmes(alice.cookie), bruno: await gemmes(bruno.cookie) };

    const reponse = await choisir('alice'); // le pseudo se tape sans faire attention aux majuscules
    expect(reponse.statusCode).toBe(200);
    expect(parrainageReponseSchema.parse(reponse.json())).toMatchObject({ referrer: 'Alice', rewarded: false });
    expect(parrainageReponseSchema.parse(await lire('/me/referral', alice.cookie))).toMatchObject({
      referrer: null,
      referees: 1,
      rewardedReferees: 0,
    });

    for (const insee of ['44001', '44002']) expect((await acheter(insee)).statusCode).toBe(200);
    expect(await gemmes(bruno.cookie)).toBe(avant.bruno);

    expect((await acheter('44003')).statusCode).toBe(200);
    expect(await gemmes(bruno.cookie)).toBe(avant.bruno + 50);
    expect(await gemmes(alice.cookie)).toBe(avant.alice + 50);
    expect(parrainageReponseSchema.parse(await lire('/me/referral', bruno.cookie)).rewarded).toBe(true);
    expect(parrainageReponseSchema.parse(await lire('/me/referral', alice.cookie)).rewardedReferees).toBe(1);
    const [message] = notificationsReponseSchema.parse(await lire('/me/notifications', alice.cookie)).notifications;
    expect(message).toMatchObject({ kind: 'gift_received', payload: { currency: 'gems', amount: 50 } });
    expect(message?.payload).toMatchObject({ message: expect.stringContaining('Bruno a 3 communes') });

    // Vendre une commune puis en racheter une ne paie pas une deuxième fois.
    expect((await acheter('44003', 'sell')).statusCode).toBe(200);
    expect((await acheter('44004')).statusCode).toBe(200);
    expect(await gemmes(alice.cookie)).toBe(avant.alice + 50);
    expect(await gemmes(bruno.cookie)).toBe(avant.bruno + 50);
  });

  it('déjà 3 communes au moment de choisir : payé tout de suite', async () => {
    const { db, alice, bruno, choisir, gemmes } = await partie();
    db.prepare("UPDATE territories SET owner_id = ?, acquired_at = 1 WHERE insee_code <> '44004'").run(bruno.id);
    const avant = await gemmes(alice.cookie);
    await choisir('Alice');
    expect(await gemmes(alice.cookie)).toBe(avant + 50);
  });

  it('refuse : inconnu, soi-même, un 2e parrain, son filleul, après 7 jours, plus de 10 filleuls', async () => {
    const { db, app, alice, choisir } = await partie();
    const code = async (r: ReturnType<typeof choisir>) => (await r).json().error.code;

    expect((await choisir('Personne')).statusCode).toBe(404);
    expect(await code(choisir('Bruno'))).toBe('REFERRAL_INVALID');
    await choisir('Alice');
    expect(await code(choisir('Alice'))).toBe('REFERRAL_INVALID'); // déjà un parrain
    expect(await code(choisir('Bruno', alice.cookie))).toBe('REFERRAL_INVALID'); // son filleul

    const chloe = await connecter(app, 'Chloé');
    db.prepare('UPDATE users SET created_at = created_at - ? WHERE id = ?').run(PARRAINAGE_DELAI_S + 60, chloe.id);
    expect((await choisir('Alice', chloe.cookie)).json().error.message).toMatch(/Trop tard/);

    for (let i = 2; i <= 10; i++) {
      const filleul = await connecter(app, `Filleul ${i}`);
      expect((await choisir('Alice', filleul.cookie)).statusCode).toBe(200);
    }
    const onzieme = await connecter(app, 'Filleul 11');
    expect((await choisir('Alice', onzieme.cookie)).json().error.message).toMatch(/10 filleuls/);
  });
});
