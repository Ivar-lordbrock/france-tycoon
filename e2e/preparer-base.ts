// Base de l'essai Playwright : neuve à chaque lancement, avec deux communes carrées (sans importer les vraies données).
import { rmSync } from 'node:fs';
import { fermerBase, ouvrirBase } from '../backend/src/db/connexion.ts';
import { appliquerMigrations } from '../backend/src/db/migrations.ts';
import { insererCommunes, relier } from '../backend/src/outils-test/communes.ts';

const chemin = process.env.DATABASE_PATH;
if (!chemin) throw new Error('DATABASE_PATH manquant (lancer avec `npm run test:e2e`)');
for (const fin of ['', '-wal', '-shm']) rmSync(chemin + fin, { force: true });

const db = ouvrirBase(chemin);
appliquerMigrations(db);
insererCommunes(db, [
  { insee: '42901', nom: 'Testville', population: 2000 },
  { insee: '42902', nom: 'Essaibourg', carre: [4.4, 45.4, 0.1] },
  // Un carré 2 × 2 de communes voisines, et Testville collée à Bloc-Un : communauté de communes (e2e/achat.e2e.ts).
  { insee: '42911', nom: 'Bloc-Un', population: 5000, carre: [4.0, 45.0, 0.1] },
  { insee: '42912', nom: 'Bloc-Deux', carre: [4.1, 45.0, 0.1] },
  { insee: '42913', nom: 'Bloc-Trois', carre: [4.0, 45.1, 0.1] },
  { insee: '42914', nom: 'Bloc-Quatre', carre: [4.1, 45.1, 0.1] },
]);
relier(db, [
  ['42901', '42911'],
  ['42911', '42912'],
  ['42911', '42913'],
  ['42912', '42914'],
  ['42913', '42914'],
]);
fermerBase(db);
