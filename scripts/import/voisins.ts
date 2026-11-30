// Communes limitrophes (communautés de communes, docs/05 § 5.14) : contours bruts data/raw/api-geo → territory_neighbors.
//
//   npm run import:voisins                   après import:communes (contours en cache), remplit territory_neighbors
//   npm run import:voisins -- --sql f.sql    écrit les paires en SQL (données de la migration 021)
//   --contours <dossier>                     autre cache de contours bruts
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { FeatureCollection } from 'geojson';
import { chargerFichierEnv, lireConfig, RACINE } from '../../backend/src/config.ts';
import { fermerBase, ouvrirBase } from '../../backend/src/db/connexion.ts';
import { appliquerMigrations } from '../../backend/src/db/migrations.ts';
import type { Surface } from './lib/geometrie.ts';
import { pairesVoisines } from './lib/voisins.ts';

const { values: options } = parseArgs({
  options: { base: { type: 'string' }, sql: { type: 'string' }, contours: { type: 'string' } },
});

const dossier = options.contours ? resolve(options.contours) : join(RACINE, 'data/raw/api-geo');
const fichiers = readdirSync(dossier).filter((f) => /^communes-.+\.json$/.test(f));
if (fichiers.length === 0) throw new Error(`Aucun contour dans ${dossier} : lancer d'abord npm run import:communes`);

function* communes() {
  for (const f of fichiers) {
    const collection = JSON.parse(readFileSync(join(dossier, f), 'utf8')) as FeatureCollection<Surface | null>;
    for (const { properties, geometry } of collection.features) {
      if (geometry) yield { code: String(properties?.code), geometrie: geometry };
    }
  }
}

const paires = pairesVoisines(communes());
console.log(`${paires.length} paires de communes limitrophes (${fichiers.length} fichiers)`);

if (options.sql) {
  const lignes: string[] = [];
  for (let i = 0; i < paires.length; i += 8) {
    lignes.push(
      paires
        .slice(i, i + 8)
        .map(([a, b]) => `('${a}','${b}')`)
        .join(','),
    );
  }
  writeFileSync(resolve(options.sql), `${lignes.join(',\n')};\n`);
  console.log(`SQL écrit dans ${options.sql}`);
} else {
  chargerFichierEnv();
  const db = ouvrirBase(options.base ? resolve(options.base) : lireConfig().cheminBase);
  appliquerMigrations(db);
  const inserer = db.prepare<[string, string]>(`INSERT INTO territory_neighbors (territory_id, neighbor_id)
    SELECT a.id, b.id FROM territories AS a, territories AS b WHERE a.insee_code = ? AND b.insee_code = ?`);
  db.transaction(() => {
    db.exec('DELETE FROM territory_neighbors');
    for (const [a, b] of paires) {
      inserer.run(a, b);
      inserer.run(b, a);
    }
  }).immediate();
  console.log(
    `${db.prepare('SELECT count(*) FROM territory_neighbors').pluck().get()} lignes dans territory_neighbors`,
  );
  fermerBase(db);
}
