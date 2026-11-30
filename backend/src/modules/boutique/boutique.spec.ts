import {
  achatBoutiqueReponseSchema,
  blasonReponseSchema,
  boutiqueReponseSchema,
  ficheCommuneSchema,
  moiReponseSchema,
  portefeuilleReponseSchema,
  saisonDeLaSemaine,
  semaineParis,
} from '@france-tycoon/shared';
import { describe, expect, it } from 'vitest';
import { appDeTest, baseDeTest, connecter } from '../../outils-test/base.ts';
import { insererCommunes } from '../../outils-test/communes.ts';
import { creerLecteurCalendrier } from '../reglages/calendrier.ts';
import { creerBoutique } from './boutique.ts';

async function partie(enVente = ['boost_revenu_10_24h', 'file_construction_2', 'emplacement_territoire']) {
  const db = baseDeTest();
  db.prepare('UPDATE shop_items SET is_active = sku IN (SELECT value FROM json_each(?))').run(JSON.stringify(enVente));
  insererCommunes(db, [{ insee: '42001', nom: 'Commune A', population: 5_000 }]);
  const app = appDeTest(db);
  const alice = await connecter(app, 'Alice');
  const donner = (gemmes: number, cash = 0) =>
    db.prepare('UPDATE users SET premium_currency = ?, cash = ? WHERE id = ?').run(gemmes, cash, alice.id);
  const acheter = (sku: string, currency: 'gems' | 'cash' = 'gems') =>
    app.inject({
      method: 'POST',
      url: '/api/v1/shop/purchase',
      headers: { cookie: alice.cookie },
      payload: { sku, currency },
    });
  const lire = async (url: string, cookie: string | undefined = alice.cookie) =>
    (await app.inject({ method: 'GET', url: `/api/v1${url}`, headers: cookie ? { cookie } : {} })).json();
  const poster = (url: string, payload: object) =>
    app.inject({ method: 'POST', url: `/api/v1/shop${url}`, headers: { cookie: alice.cookie }, payload });
  return { db, app, alice, donner, acheter, lire, poster };
}

describe('boutique (5.8)', () => {
  it('est fermée tant qu’aucun objet n’est en vente', async () => {
    const { lire, acheter, donner } = await partie([]);
    expect(boutiqueReponseSchema.parse(await lire('/shop/items', undefined))).toEqual({ items: [] });
    donner(100);
    const refus = await acheter('boost_revenu_10_24h');
    expect(refus.statusCode).toBe(404);
    expect(refus.json().error.code).toBe('SHOP_ITEM_UNAVAILABLE');
  });

  it('montre le catalogue à tous, avec ce que j’ai déjà quand je suis connecté', async () => {
    const { lire } = await partie();
    const { items } = boutiqueReponseSchema.parse(await lire('/shop/items', undefined));
    expect(items.map((o) => [o.sku, o.priceGems, o.priceCash, o.owned])).toEqual([
      ['boost_revenu_10_24h', 30, null, 0],
      ['file_construction_2', 300, 2_000_000, 0],
      ['emplacement_territoire', 500, 25_000_000, 0],
    ]);
  });

  it('le boost se paie en gemmes, dure 24 h, et un seul à la fois', async () => {
    const { db, alice, donner, acheter } = await partie();
    donner(70);
    const avant = Math.floor(Date.now() / 1000);
    const achat = achatBoutiqueReponseSchema.parse((await acheter('boost_revenu_10_24h')).json());
    expect(achat.wallet.gems).toBe(40);
    expect(achat.item.owned).toBe(1);
    expect(achat.item.activeUntil).toBeGreaterThanOrEqual(avant + 86_400);

    const encore = await acheter('boost_revenu_10_24h');
    expect(encore.statusCode).toBe(409);
    expect(encore.json().error.code).toBe('SHOP_LIMIT_REACHED');

    const journal = db
      .prepare(
        "SELECT currency, amount, reason, ref_type FROM wallet_transactions WHERE user_id = ? AND reason = 'shop_purchase'",
      )
      .all(alice.id);
    expect(journal).toEqual([{ currency: 'gems', amount: -30, reason: 'shop_purchase', ref_type: 'user_item' }]);
  });

  it('le boost ne s’achète pas en ₮, et sans assez de gemmes rien ne bouge', async () => {
    const { db, alice, donner, acheter } = await partie();
    donner(10, 1_000_000);
    expect((await acheter('boost_revenu_10_24h', 'cash')).json().error.code).toBe('SHOP_ITEM_UNAVAILABLE');
    const pauvre = await acheter('boost_revenu_10_24h');
    expect(pauvre.statusCode).toBe(409);
    expect(pauvre.json().error).toMatchObject({
      code: 'INSUFFICIENT_FUNDS',
      details: { missing: 20, currency: 'gems' },
    });
    expect(db.prepare('SELECT count(*) FROM user_items WHERE user_id = ?').pluck().get(alice.id)).toBe(0);
  });

  it('la 2ᵉ file de construction et l’emplacement s’achètent en ₮ ou en gemmes, une seule fois', async () => {
    const { lire, donner, acheter } = await partie();
    donner(500, 2_000_000);
    const moiAvant = moiReponseSchema.parse(await lire('/me'));

    expect((await acheter('file_construction_2', 'cash')).json().wallet.cash).toBe(0);
    expect((await acheter('emplacement_territoire', 'gems')).json().wallet.gems).toBe(0);
    const moi = moiReponseSchema.parse(await lire('/me'));
    expect(moi.buildQueueSlots).toBe(2);
    expect(moi.territories.max).toBe(moiAvant.territories.max + 1);

    donner(1_000, 30_000_000);
    expect((await acheter('file_construction_2')).json().error.code).toBe('SHOP_LIMIT_REACHED');
    expect((await acheter('emplacement_territoire', 'cash')).json().error.code).toBe('SHOP_LIMIT_REACHED');
  });

  it('le boost compte dans mes revenus pendant ses 24 h, pas après', async () => {
    const { db, alice, donner, acheter, lire } = await partie();
    db.prepare('UPDATE territories SET owner_id = ?, acquired_at = 1 WHERE insee_code = ?').run(alice.id, '42001');
    const sans = moiReponseSchema.parse(await lire('/me')).incomePerHour;
    donner(30);
    await acheter('boost_revenu_10_24h');
    expect(moiReponseSchema.parse(await lire('/me')).incomePerHour).toBe(Math.round((sans * 110) / 100));

    const debut = db.prepare('SELECT acquired_at FROM user_items').pluck().get() as number;
    const cal = creerLecteurCalendrier(db)(debut - 10, debut + 2 * 86_400, alice.id);
    expect(cal.ruptures).toEqual([debut, debut + 86_400]);
    expect(cal.a(debut + 60).income).toBe(110);
    expect(cal.a(debut + 86_400).income).toBe(100);
    // Sans le joueur (bandeau des événements, autres joueurs) : rien.
    expect(creerLecteurCalendrier(db)(debut + 60).a(debut + 60).income).toBe(100);
  });

  it('une fête dans ma commune : +30 % pendant 24 h, une à la fois, chez moi seulement', async () => {
    const { db, alice, donner, lire, poster } = await partie();
    donner(40);
    expect((await poster('/festival', { insee: '42001' })).json().error.code).toBe('FORBIDDEN');
    expect((await poster('/festival', { insee: '99999' })).json().error.code).toBe('TERRITORY_NOT_FOUND');

    db.prepare('UPDATE territories SET owner_id = ?, acquired_at = 1 WHERE insee_code = ?').run(alice.id, '42001');
    const sans = moiReponseSchema.parse(await lire('/me')).incomePerHour;
    const avant = Math.floor(Date.now() / 1000);
    expect(portefeuilleReponseSchema.parse((await poster('/festival', { insee: '42001' })).json()).wallet.gems).toBe(
      25,
    );
    expect(moiReponseSchema.parse(await lire('/me')).incomePerHour).toBe(Math.round((sans * 130) / 100));
    const { festival } = ficheCommuneSchema.parse(await lire('/territories/42001'));
    expect(festival?.pct).toBe(30);
    expect(festival?.until).toBeGreaterThanOrEqual(avant + 86_400);

    const encore = await poster('/festival', { insee: '42001' });
    expect(encore.statusCode).toBe(409);
    expect(encore.json().error.code).toBe('SHOP_LIMIT_REACHED');
    expect(db.prepare("SELECT ref_type FROM wallet_transactions WHERE reason = 'shop_purchase'").pluck().all()).toEqual(
      ['territory_festival'],
    );
  });

  it('accélérer finit un chantier s’il reste 2 h au plus : 1 gemme par tranche de 10 min', async () => {
    const { db, alice, donner, poster } = await partie();
    db.prepare('UPDATE territories SET owner_id = ?, acquired_at = 1 WHERE insee_code = ?').run(alice.id, '42001');
    const maintenant = Math.floor(Date.now() / 1000);
    const id = db
      .prepare(`
        INSERT INTO buildings (territory_id, building_type_id, level, target_level, works_started_at, works_ends_at,
          works_cost, invested_cash)
        SELECT t.id, bt.id, 0, 1, ?, ?, 1000, 1000 FROM territories AS t, building_types AS bt
        WHERE t.insee_code = '42001' AND bt.code = 'residence' RETURNING id`)
      .pluck()
      .get(maintenant, maintenant + 3 * 3_600) as number;
    donner(20);
    const tot = await poster('/speedup', { buildingId: id });
    expect(tot.statusCode).toBe(409);
    expect(tot.json().error.code).toBe('SHOP_LIMIT_REACHED');

    db.prepare('UPDATE buildings SET works_ends_at = ? WHERE id = ?').run(maintenant + 30 * 60, id);
    expect(portefeuilleReponseSchema.parse((await poster('/speedup', { buildingId: id })).json()).wallet.gems).toBe(17);
    expect(db.prepare('SELECT level, target_level AS cible FROM buildings WHERE id = ?').get(id)).toEqual({
      level: 1,
      cible: null,
    });
    expect((await poster('/speedup', { buildingId: id })).json().error.code).toBe('NO_WORKS_IN_PROGRESS');
  });

  it('un style acheté se porte tout de suite et se voit sur la carte ; on peut le retirer', async () => {
    const { db, app, alice, donner, acheter, lire, poster } = await partie(['skin_tour_eiffel', 'skin_phare_breton']);
    db.prepare('UPDATE territories SET owner_id = ?, acquired_at = 1 WHERE insee_code = ?').run(alice.id, '42001');
    const style = async () => {
      const carte = await app.inject({ method: 'GET', url: '/api/v1/map/territories?bbox=4.2,45.3,4.5,45.6&zoom=10' });
      return carte.json().features[0].properties.skin;
    };
    expect(await style()).toBeNull();

    donner(100);
    const achat = achatBoutiqueReponseSchema.parse((await acheter('skin_tour_eiffel')).json());
    expect(achat.item).toMatchObject({ skin: 'tour_eiffel', equipped: true, owned: 1 });
    expect(await style()).toBe('tour_eiffel');

    await acheter('skin_phare_breton');
    expect(await style()).toBe('phare_breton'); // un seul style porté à la fois

    const retire = boutiqueReponseSchema.parse((await poster('/equip', { sku: null })).json());
    expect(retire.items.map((o) => o.equipped)).toEqual([false, false]);
    expect(await style()).toBeNull();
    expect(
      boutiqueReponseSchema.parse((await poster('/equip', { sku: 'skin_tour_eiffel' })).json()).items[0]?.equipped,
    ).toBe(true);
    expect(await style()).toBe('tour_eiffel');
    expect((await poster('/equip', { sku: 'boost_revenu_10_24h' })).json().error.code).toBe('SHOP_ITEM_UNAVAILABLE');
    expect(boutiqueReponseSchema.parse(await lire('/shop/items')).items[0]?.equipped).toBe(true);
  });

  it('le boost de 7 jours attend la fin du boost de 24 h, et se voit en cours sur les deux', async () => {
    const { donner, acheter, lire } = await partie(['boost_revenu_10_24h', 'boost_revenu_10_7j']);
    donner(200);
    await acheter('boost_revenu_10_24h');
    const refus = await acheter('boost_revenu_10_7j');
    expect(refus.json().error.code).toBe('SHOP_LIMIT_REACHED');
    const { items } = boutiqueReponseSchema.parse(await lire('/shop/items'));
    const [jour, semaine] = items.map((o) => o.activeUntil);
    expect(jour).not.toBeNull();
    expect(semaine).toBe(jour);
  });

  it('grande fête 48 h, marché de Noël en hiver seulement, fête intercommunale sur toute la communauté', async () => {
    const { db, alice, donner, lire, poster } = await partie();
    insererCommunes(db, [
      { insee: '42002', nom: 'Commune B', population: 1_000 },
      { insee: '42003', nom: 'Commune C', population: 1_000 },
      { insee: '42004', nom: 'Commune D', population: 1_000 },
    ]);
    db.prepare('UPDATE territories SET owner_id = ?, acquired_at = 1').run(alice.id);
    const cc = db
      .prepare("INSERT INTO communities (owner_id, name, created_at) VALUES (?, 'CC Test', 1) RETURNING id")
      .pluck()
      .get(alice.id);
    db.prepare("UPDATE territories SET community_id = ? WHERE insee_code IN ('42002', '42003')").run(cc);
    donner(200);
    const gemmes = async () => moiReponseSchema.parse(await lire('/me')).wallet.gems;

    // Grande fête : 25 gemmes, 48 h.
    const avant = Math.floor(Date.now() / 1000);
    await poster('/festival', { insee: '42001', kind: 'longue' });
    expect(await gemmes()).toBe(175);
    const longue = ficheCommuneSchema.parse(await lire('/territories/42001')).festival;
    expect(longue?.until).toBeGreaterThanOrEqual(avant + 48 * 3_600);

    // Intercommunale : +20 % sur B et C, 45 gemmes une fois ; pas sur D (hors communauté).
    expect((await poster('/festival', { insee: '42004', kind: 'intercommunale' })).statusCode).toBe(409);
    await poster('/festival', { insee: '42002', kind: 'intercommunale' });
    expect(await gemmes()).toBe(130);
    for (const insee of ['42002', '42003']) {
      expect(ficheCommuneSchema.parse(await lire(`/territories/${insee}`)).festival?.pct).toBe(20);
    }
    expect(ficheCommuneSchema.parse(await lire('/territories/42004')).festival).toBeNull();
    expect((await poster('/festival', { insee: '42003' })).json().error.code).toBe('SHOP_LIMIT_REACHED');

    // Marché de Noël : refusé hors de la semaine d'hiver, +50 % en montagne pendant l'hiver.
    db.prepare("UPDATE territories SET season_profile = 'montagne' WHERE insee_code = '42004'").run();
    const boutique = creerBoutique(db);
    const jour = (hiver: boolean) => {
      let t = avant;
      while ((saisonDeLaSemaine(semaineParis(t)) === 'hiver') !== hiver) t += 86_400;
      return t;
    };
    expect(() => boutique.organiserFete(alice.id, '42004', 'noel', jour(false))).toThrow(/hiver/);
    boutique.organiserFete(alice.id, '42004', 'noel', jour(true));
    expect(
      db.prepare('SELECT income_pct, gems_paid FROM territory_festivals ORDER BY id DESC LIMIT 1').raw().get(),
    ).toEqual([50, 20]);
  });

  it('le blason : 40 gemmes la première fois, puis modifiable sans frais ; vu sur la fiche et au classement', async () => {
    const { app, db, alice, donner, lire } = await partie();
    db.prepare('UPDATE territories SET owner_id = ?, acquired_at = 1 WHERE insee_code = ?').run(alice.id, '42001');
    const poser = (payload: object) =>
      app.inject({ method: 'PUT', url: '/api/v1/shop/coat-of-arms', headers: { cookie: alice.cookie }, payload });
    const blason = { partition: 'coupe', colors: ['azur', 'or'], charge: 'coq' };

    donner(30);
    expect((await poser(blason)).json().error.code).toBe('INSUFFICIENT_FUNDS');
    expect(moiReponseSchema.parse(await lire('/me')).coatOfArms).toBeNull();
    expect((await poser({ ...blason, charge: 'dragon' })).statusCode).toBe(400);

    donner(50);
    expect(blasonReponseSchema.parse((await poser(blason)).json()).wallet.gems).toBe(10);
    const autre = { ...blason, partition: 'ecartele', charge: 'ancre' };
    expect(blasonReponseSchema.parse((await poser(autre)).json()).wallet.gems).toBe(10);

    expect(moiReponseSchema.parse(await lire('/me')).coatOfArms).toEqual(autre);
    expect(ficheCommuneSchema.parse(await lire('/territories/42001', undefined)).owner?.coatOfArms).toEqual(autre);
    expect((await lire('/leaderboard?scope=national')).players[0]?.coatOfArms).toEqual(autre);
    expect((await lire('/players/Alice')).coatOfArms).toEqual(autre);
  });

  it('un titre acheté s’affiche au classement et sur le profil, sans toucher au style ; on peut le retirer', async () => {
    const { donner, acheter, lire, poster } = await partie(['skin_tour_eiffel', 'titre_maire_batisseur']);
    const titres = async () => [
      (await lire('/leaderboard?scope=national')).players[0]?.title,
      (await lire('/players/Alice')).title,
    ];
    expect(await titres()).toEqual([null, null]);

    donner(100);
    await acheter('skin_tour_eiffel');
    const achat = achatBoutiqueReponseSchema.parse((await acheter('titre_maire_batisseur')).json());
    expect(achat.item).toMatchObject({ kind: 'title', title: 'Maire bâtisseur', equipped: true, priceGems: 20 });
    expect(achat.wallet.gems).toBe(30);
    expect(await titres()).toEqual(['Maire bâtisseur', 'Maire bâtisseur']);

    const retire = boutiqueReponseSchema.parse((await poster('/equip', { sku: null, kind: 'title' })).json());
    expect(retire.items.map((o) => [o.sku, o.equipped])).toEqual([
      ['skin_tour_eiffel', true],
      ['titre_maire_batisseur', false],
    ]);
    expect(await titres()).toEqual([null, null]);
    expect((await poster('/equip', { sku: 'skin_tour_eiffel', kind: 'title' })).statusCode).toBe(404);
  });
});
