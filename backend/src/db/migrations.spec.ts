import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ouvrirBase } from './connexion.ts';
import { appliquerMigrations, lireMigrations, versionDuSchema } from './migrations.ts';

const dossiers: string[] = [];

function dossierMigrations(fichiers: Record<string, string>): string {
  const dossier = mkdtempSync(join(tmpdir(), 'ft-migrations-'));
  dossiers.push(dossier);
  for (const [nom, sql] of Object.entries(fichiers)) writeFileSync(join(dossier, nom), sql);
  return dossier;
}

afterEach(() => {
  for (const dossier of dossiers.splice(0)) rmSync(dossier, { recursive: true, force: true });
});

describe('exécuteur de migrations', () => {
  it('applique les migrations du dépôt et les note dans schema_migrations', () => {
    const db = ouvrirBase(':memory:');
    expect(versionDuSchema(db)).toBeNull();

    const { appliquees } = appliquerMigrations(db);

    expect(appliquees).toEqual([
      '001_initial.sql',
      '002_seed.sql',
      '003_economie_etape3.sql',
      '004_reste_revenus.sql',
      '005_deplacement_capitale.sql',
      '006_quetes.sql',
      '007_tutoriel_ordre.sql',
      '008_couleurs_joueurs.sql',
      '009_feuille_de_route.sql',
      '010_admin_grades.sql',
      '011_admin_joueurs.sql',
      '012_admin_territoires.sql',
      '013_admin_live.sql',
      '014_admin_reglages.sql',
      '015_admin_triche.sql',
      '016_appels_a_projets.sql',
      '017_saisons.sql',
      '018_profils_saisons.sql',
      '019_mails_rappel.sql',
      '020_saisons_actives.sql',
      '021_communes_voisines.sql',
      '022_communautes.sql',
      '023_tuto_communautes.sql',
      '024_fetes_locales.sql',
      '025_boutique_ouverte.sql',
      '026_boutique_sans_annonce.sql',
      '027_titres_de_maire.sql',
      '028_annonce_boutique.sql',
      '029_jumelages.sql',
      '030_boutique_fetes_titres_blason.sql',
      '031_parrainage.sql',
    ]);
    expect(versionDuSchema(db)).toBe('031');
    expect(db.prepare('SELECT count(*) FROM building_types').pluck().get()).toBe(7);
    const traces = db.prepare('SELECT version, name, length(checksum) AS l FROM schema_migrations').all();
    expect(traces).toEqual([
      { version: '001', name: '001_initial.sql', l: 64 },
      { version: '002', name: '002_seed.sql', l: 64 },
      { version: '003', name: '003_economie_etape3.sql', l: 64 },
      { version: '004', name: '004_reste_revenus.sql', l: 64 },
      { version: '005', name: '005_deplacement_capitale.sql', l: 64 },
      { version: '006', name: '006_quetes.sql', l: 64 },
      { version: '007', name: '007_tutoriel_ordre.sql', l: 64 },
      { version: '008', name: '008_couleurs_joueurs.sql', l: 64 },
      { version: '009', name: '009_feuille_de_route.sql', l: 64 },
      { version: '010', name: '010_admin_grades.sql', l: 64 },
      { version: '011', name: '011_admin_joueurs.sql', l: 64 },
      { version: '012', name: '012_admin_territoires.sql', l: 64 },
      { version: '013', name: '013_admin_live.sql', l: 64 },
      { version: '014', name: '014_admin_reglages.sql', l: 64 },
      { version: '015', name: '015_admin_triche.sql', l: 64 },
      { version: '016', name: '016_appels_a_projets.sql', l: 64 },
      { version: '017', name: '017_saisons.sql', l: 64 },
      { version: '018', name: '018_profils_saisons.sql', l: 64 },
      { version: '019', name: '019_mails_rappel.sql', l: 64 },
      { version: '020', name: '020_saisons_actives.sql', l: 64 },
      { version: '021', name: '021_communes_voisines.sql', l: 64 },
      { version: '022', name: '022_communautes.sql', l: 64 },
      { version: '023', name: '023_tuto_communautes.sql', l: 64 },
      { version: '024', name: '024_fetes_locales.sql', l: 64 },
      { version: '025', name: '025_boutique_ouverte.sql', l: 64 },
      { version: '026', name: '026_boutique_sans_annonce.sql', l: 64 },
      { version: '027', name: '027_titres_de_maire.sql', l: 64 },
      { version: '028', name: '028_annonce_boutique.sql', l: 64 },
      { version: '029', name: '029_jumelages.sql', l: 64 },
      { version: '030', name: '030_boutique_fetes_titres_blason.sql', l: 64 },
      { version: '031', name: '031_parrainage.sql', l: 64 },
    ]);
  });

  it('018 classe les communes : listes officielles, littoral d’abord, puis rural sous 100 hab/km²', () => {
    const avant018 = lireMigrations().filter((m) => m.name < '018');
    const db = ouvrirBase(':memory:');
    appliquerMigrations(db, dossierMigrations(Object.fromEntries(avant018.map((m) => [m.name, m.sql]))));
    const inserer = db.prepare(`INSERT INTO territories (insee_code, name, department_code, region_type, zone_code,
      population, area_km2, center_lat, center_lng, base_value, building_slots)
      VALUES (?, ?, ?, 'metropole', 'MET', ?, ?, 46, 2, 1000, 5)`);
    inserer.run('17300', 'La Rochelle', '17', 79851, 30.01); // littoral (mer)
    inserer.run('74056', 'Chamonix-Mont-Blanc', '74', 8705, 245.4); // montagne
    inserer.run('2A004', 'Ajaccio', '2A', 76320, 82.49); // dans les deux listes : littoral
    inserer.run('75056', 'Paris', '75', 2103778, 105.36); // dense : sans profil
    inserer.run('23001', 'Ahun', '23', 1394, 34.01); // rural

    appliquerMigrations(db);

    expect(db.prepare('SELECT insee_code, season_profile FROM territories ORDER BY id').raw().all()).toEqual([
      ['17300', 'littoral'],
      ['74056', 'montagne'],
      ['2A004', 'littoral'],
      ['75056', null],
      ['23001', 'rural'],
    ]);
  });

  it('008 donne une couleur de la palette aux joueurs restés au bleu par défaut', () => {
    const avant008 = lireMigrations().filter((m) => m.name < '008');
    const db = ouvrirBase(':memory:');
    appliquerMigrations(db, dossierMigrations(Object.fromEntries(avant008.map((m) => [m.name, m.sql]))));
    db.exec(`INSERT INTO users (google_id, email, pseudo, marker_color) VALUES
      ('g1', 'a@exemple.fr', 'Alice', '#2563eb'), ('g2', 'b@exemple.fr', 'Bob', '#2563eb'),
      ('g3', 'c@exemple.fr', 'Chloé', '#123456')`);

    appliquerMigrations(db);

    expect(db.prepare('SELECT marker_color FROM users ORDER BY id').pluck().all()).toEqual([
      '#2563eb',
      '#dc2626',
      '#123456',
    ]);
  });

  it('021 range les communes limitrophes dans les deux sens', () => {
    const avant021 = lireMigrations().filter((m) => m.name < '021');
    const db = ouvrirBase(':memory:');
    appliquerMigrations(db, dossierMigrations(Object.fromEntries(avant021.map((m) => [m.name, m.sql]))));
    const inserer = db.prepare(`INSERT INTO territories (insee_code, name, department_code, region_type, zone_code,
      population, area_km2, center_lat, center_lng, base_value, building_slots)
      VALUES (?, ?, ?, 'metropole', 'MET', 1000, 10, 46, 2, 1000, 5)`);
    inserer.run('75056', 'Paris', '75');
    inserer.run('92012', 'Boulogne-Billancourt', '92');
    inserer.run('29083', 'Île-de-Sein', '29');

    appliquerMigrations(db);

    expect(db.prepare('SELECT territory_id, neighbor_id FROM territory_neighbors ORDER BY 1').raw().all()).toEqual([
      [1, 2],
      [2, 1],
    ]);
  });

  it('020 annonce les saisons à chaque joueur, sauf les comptes supprimés', () => {
    const avant020 = lireMigrations().filter((m) => m.name < '020');
    const db = ouvrirBase(':memory:');
    appliquerMigrations(db, dossierMigrations(Object.fromEntries(avant020.map((m) => [m.name, m.sql]))));
    db.exec(`INSERT INTO users (google_id, email, pseudo, status) VALUES
      ('g1', 'a@exemple.fr', 'Alice', 'active'), ('g2', 'b@exemple.fr', 'Bob', 'deleted')`);

    const jusqua020 = lireMigrations().filter((m) => m.name < '021');
    appliquerMigrations(db, dossierMigrations(Object.fromEntries(jusqua020.map((m) => [m.name, m.sql]))));

    const annonces = db
      .prepare("SELECT user_id AS u, payload FROM notifications WHERE kind = 'announcement'")
      .all() as {
      u: number;
      payload: string;
    }[];
    expect(annonces.map((a) => a.u)).toEqual([1]);
    expect(JSON.parse(annonces[0]?.payload ?? '{}').message).toMatch(/^Les saisons sont lancées/);
  });

  it('023 reprend le tutoriel des anciens joueurs aux 3 nouveautés et leur annonce les communautés', () => {
    const avant023 = lireMigrations().filter((m) => m.name < '023');
    const db = ouvrirBase(':memory:');
    appliquerMigrations(db, dossierMigrations(Object.fromEntries(avant023.map((m) => [m.name, m.sql]))));
    // Alice a fini le tutoriel, Bruno l'a passé, Chloé en est à l'étape 2, Denis a supprimé son compte.
    db.exec(`INSERT INTO users (google_id, email, pseudo, status, tutorial_completed_at, tutorial_skipped) VALUES
      ('g1', 'a@exemple.fr', 'Alice', 'active', 100, 0), ('g2', 'b@exemple.fr', 'Bruno', 'active', NULL, 1),
      ('g3', 'c@exemple.fr', 'Chloé', 'active', NULL, 0), ('g4', 'd@exemple.fr', 'Denis', 'deleted', 100, 0)`);
    db.exec(`INSERT INTO user_tutorial_steps (user_id, tutorial_id)
      SELECT 1, id FROM tutorials UNION ALL SELECT 3, id FROM tutorials WHERE position = 1`);

    const jusqua023 = lireMigrations().filter((m) => m.name < '024');
    appliquerMigrations(db, dossierMigrations(Object.fromEntries(jusqua023.map((m) => [m.name, m.sql]))));

    expect(db.prepare('SELECT step_key FROM tutorials WHERE position > 10 ORDER BY position').pluck().all()).toEqual([
      'saisons',
      'communautes',
      'regrouper',
    ]);
    const joueurs = db
      .prepare(`SELECT pseudo, tutorial_completed_at AS fini, tutorial_skipped AS passe,
        (SELECT count(*) FROM user_tutorial_steps AS s WHERE s.user_id = u.id) AS faites FROM users AS u ORDER BY id`)
      .all();
    expect(joueurs).toEqual([
      { pseudo: 'Alice', fini: null, passe: 0, faites: 10 },
      { pseudo: 'Bruno', fini: null, passe: 0, faites: 10 },
      { pseudo: 'Chloé', fini: null, passe: 0, faites: 1 },
      { pseudo: 'Denis', fini: 100, passe: 0, faites: 0 },
    ]);
    // Bruno a passé le tutoriel : ses anciennes étapes ne lui rapportent rien.
    expect(db.prepare("SELECT count(*) FROM wallet_transactions WHERE reason = 'tutorial_reward'").pluck().get()).toBe(
      0,
    );

    const annonces = db
      .prepare("SELECT user_id AS u, payload FROM notifications WHERE kind = 'announcement'")
      .all() as { u: number; payload: string }[];
    expect(annonces.map((a) => a.u)).toEqual([1, 2, 3]);
    expect(JSON.parse(annonces[0]?.payload ?? '{}').message).toMatch(/^Nouveau : les communautés de communes/);
  });

  it('025 ouvre la boutique, reprend le tutoriel à l’étape « boutique » et l’annonce ; 026 retire l’annonce', () => {
    const avant025 = lireMigrations().filter((m) => m.name < '025');
    const db = ouvrirBase(':memory:');
    appliquerMigrations(db, dossierMigrations(Object.fromEntries(avant025.map((m) => [m.name, m.sql]))));
    // Alice a fini le tutoriel (13 étapes), Bruno en est à l'étape 1.
    db.exec(`INSERT INTO users (google_id, email, pseudo, status, tutorial_completed_at) VALUES
      ('g1', 'a@exemple.fr', 'Alice', 'active', 100), ('g2', 'b@exemple.fr', 'Bruno', 'active', NULL)`);
    db.exec(`INSERT INTO user_tutorial_steps (user_id, tutorial_id)
      SELECT 1, id FROM tutorials UNION ALL SELECT 2, id FROM tutorials WHERE position = 1`);

    const jusqua025 = lireMigrations().filter((m) => m.name < '026');
    appliquerMigrations(db, dossierMigrations(Object.fromEntries(jusqua025.map((m) => [m.name, m.sql]))));

    expect(db.prepare('SELECT count(*) FROM shop_items WHERE is_active = 0').pluck().get()).toBe(0);
    expect(db.prepare('SELECT step_key FROM tutorials WHERE position = 14').pluck().get()).toBe('boutique');
    const joueurs = db
      .prepare(`SELECT tutorial_completed_at AS fini,
        (SELECT count(*) FROM user_tutorial_steps AS s WHERE s.user_id = u.id) AS faites FROM users AS u ORDER BY id`)
      .all();
    expect(joueurs).toEqual([
      { fini: null, faites: 13 },
      { fini: null, faites: 1 },
    ]);
    expect(db.prepare("SELECT count(*) FROM notifications WHERE kind = 'announcement'").pluck().get()).toBe(2);
    expect(db.prepare("SELECT status FROM roadmap_features WHERE code = 'gemmes'").pluck().get()).toBe('released');

    // 026 retire l'annonce (ouverture sans le dire), le reste ne bouge pas.
    const jusqua026 = lireMigrations().filter((m) => m.name < '027');
    appliquerMigrations(db, dossierMigrations(Object.fromEntries(jusqua026.map((m) => [m.name, m.sql]))));
    expect(db.prepare("SELECT count(*) FROM notifications WHERE kind = 'announcement'").pluck().get()).toBe(0);
    expect(db.prepare('SELECT count(*) FROM shop_items WHERE is_active = 1').pluck().get()).toBe(6);
  });

  it('030 met en vente 5 titres et le boost de 7 jours ; le blason se garde en JSON', () => {
    const db = ouvrirBase(':memory:');
    appliquerMigrations(db);
    const vente = (sorte: string) =>
      db.prepare('SELECT count(*) FROM shop_items WHERE kind = ? AND is_active = 1').pluck().get(sorte);
    expect([vente('title'), vente('income_boost')]).toEqual([8, 2]);
    expect(
      db.prepare("SELECT price_gems, duration_seconds FROM shop_items WHERE sku = 'boost_revenu_10_7j'").raw().get(),
    ).toEqual([150, 604_800]);
    db.exec(`INSERT INTO users (google_id, email, pseudo) VALUES ('g1', 'a@exemple.fr', 'Alice')`);
    expect(() => db.exec(`UPDATE users SET coat_of_arms = 'pas du json'`)).toThrow(/CHECK/);
    db.exec(`UPDATE users SET coat_of_arms = '{"partition":"plein","colors":["or","or"],"charge":"coq"}'`);
  });

  it('027 refait shop_items pour les titres sans perdre un achat ; 028 annonce la boutique', () => {
    const avant027 = lireMigrations().filter((m) => m.name < '027');
    const db = ouvrirBase(':memory:');
    appliquerMigrations(db, dossierMigrations(Object.fromEntries(avant027.map((m) => [m.name, m.sql]))));
    db.exec(`INSERT INTO users (google_id, email, pseudo) VALUES ('g1', 'a@exemple.fr', 'Alice')`);
    db.exec(`INSERT INTO user_items (id, user_id, shop_item_id, acquired_at, expires_at, is_equipped, source)
      SELECT 7, 1, id, 100, NULL, 1, 'shop' FROM shop_items WHERE sku = 'skin_tour_eiffel'`);
    const achats = () => db.prepare('SELECT * FROM user_items').all();
    const avant = achats();

    const jusqua029 = lireMigrations().filter((m) => m.name < '030');
    appliquerMigrations(db, dossierMigrations(Object.fromEntries(jusqua029.map((m) => [m.name, m.sql]))));

    expect(achats()).toEqual(avant);
    expect(db.pragma('foreign_key_check')).toEqual([]);
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(
      db
        .prepare("SELECT sku, price_gems FROM shop_items WHERE kind = 'title' AND is_active = 1 ORDER BY id")
        .raw()
        .all(),
    ).toEqual([
      ['titre_maire_batisseur', 20],
      ['titre_roi_du_terroir', 30],
      ['titre_seigneur_ronds_points', 40],
    ]);
    expect(db.prepare('SELECT count(*) FROM shop_items').pluck().get()).toBe(9);

    // 028 : le tuto montre l'onglet « Boutique », annonce à Alice.
    expect(db.prepare("SELECT body FROM tutorials WHERE step_key = 'boutique'").pluck().get()).toMatch(
      /^Touche « Boutique »/,
    );
    const annonce = db.prepare("SELECT payload FROM notifications WHERE kind = 'announcement'").pluck().all();
    expect(annonce).toHaveLength(1);
    expect(JSON.parse(String(annonce[0])).message).toMatch(/^Nouveau : la boutique est ouverte/);
  });

  it('003 donne un territoire de plus aux joueurs déjà inscrits (4 au départ)', () => {
    const [m001, m002] = lireMigrations();
    if (!m001 || !m002) throw new Error('migrations 001 et 002 introuvables');
    const avant003 = dossierMigrations({ [m001.name]: m001.sql, [m002.name]: m002.sql });
    const db = ouvrirBase(':memory:');
    appliquerMigrations(db, avant003);
    db.exec("INSERT INTO users (google_id, email, pseudo) VALUES ('g1', 'a@exemple.fr', 'Alice')");

    expect(appliquerMigrations(db).appliquees[0]).toBe('003_economie_etape3.sql');
    expect(db.prepare('SELECT max_territories FROM users').pluck().get()).toBe(4);
  });

  it('ne rejoue rien au deuxième lancement', () => {
    const db = ouvrirBase(':memory:');
    appliquerMigrations(db);
    expect(appliquerMigrations(db).appliquees).toEqual([]);
  });

  it('applique seulement les nouvelles migrations, dans l’ordre des numéros', () => {
    const dossier = dossierMigrations({
      '002_b.sql': 'CREATE TABLE b (id INTEGER PRIMARY KEY) STRICT;',
      '001_a.sql': 'CREATE TABLE a (id INTEGER PRIMARY KEY) STRICT;',
      'notes.txt': 'ignoré',
    });
    const db = ouvrirBase(':memory:');
    expect(appliquerMigrations(db, dossier).appliquees).toEqual(['001_a.sql', '002_b.sql']);

    writeFileSync(join(dossier, '003_c.sql'), 'CREATE TABLE c (id INTEGER PRIMARY KEY) STRICT;');
    expect(appliquerMigrations(db, dossier).appliquees).toEqual(['003_c.sql']);
  });

  it('annule une migration en échec (rien à moitié appliqué)', () => {
    const dossier = dossierMigrations({
      '001_a.sql': 'CREATE TABLE a (id INTEGER PRIMARY KEY) STRICT; INSERT INTO table_absente VALUES (1);',
    });
    const db = ouvrirBase(':memory:');
    expect(() => appliquerMigrations(db, dossier)).toThrow(/table_absente/);
    expect(db.prepare("SELECT count(*) FROM sqlite_schema WHERE name = 'a'").pluck().get()).toBe(0);
    expect(db.prepare('SELECT count(*) FROM schema_migrations').pluck().get()).toBe(0);
  });

  it('refuse une migration modifiée après coup', () => {
    const dossier = dossierMigrations({ '001_a.sql': 'CREATE TABLE a (id INTEGER PRIMARY KEY) STRICT;' });
    const db = ouvrirBase(':memory:');
    appliquerMigrations(db, dossier);

    writeFileSync(join(dossier, '001_a.sql'), 'CREATE TABLE a (id INTEGER PRIMARY KEY, x TEXT) STRICT;');
    expect(() => appliquerMigrations(db, dossier)).toThrow(/modifiée après avoir été appliquée/);
  });

  it('refuse une base plus récente que le code', () => {
    const dossier = dossierMigrations({ '001_a.sql': 'SELECT 1;' });
    const db = ouvrirBase(':memory:');
    appliquerMigrations(db, dossier);
    db.prepare("INSERT INTO schema_migrations (version, name, checksum) VALUES ('009', '009_futur.sql', 'x')").run();
    expect(() => appliquerMigrations(db, dossier)).toThrow(/009/);
  });

  it('ne dépend pas des fins de ligne (CRLF sous Windows)', () => {
    const lf = dossierMigrations({ '001_a.sql': 'SELECT 1;\nSELECT 2;\n' });
    const crlf = dossierMigrations({ '001_a.sql': 'SELECT 1;\r\nSELECT 2;\r\n' });
    expect(lireMigrations(lf)[0]?.checksum).toBe(lireMigrations(crlf)[0]?.checksum);
  });
});
