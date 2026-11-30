import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { fermerBase, ouvrirBase } from '../backend/src/db/connexion.ts';
import { wallet } from '../backend/src/modules/wallet/wallet.ts';

const chiffres = (texte: string | null) => Number((texte ?? '').replace(/\D/g, ''));

async function acheter(page: Page, nom: string) {
  await page.getByRole('combobox', { name: 'Rechercher une commune' }).fill(nom);
  await page.getByRole('option', { name: new RegExp(nom) }).click();
  await expect(page.getByRole('heading', { name: nom })).toBeVisible();
  await page.getByRole('button', { name: /^Acheter pour / }).click();
  await page.getByRole('button', { name: 'Acheter', exact: true }).click();
  await expect(page.getByText(`${nom} est à toi`)).toBeVisible();
}

test('un nouveau joueur se connecte et achète une commune', async ({ page }) => {
  // Rien vers internet (fond de carte, Google) : l'essai ne dépend que du jeu.
  await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) => route.abort());
  await page.goto('/');

  // Connexion de test (AUTH_DEV), sans Google.
  await page.getByPlaceholder('Ton pseudo').fill('Robot Essai');
  await page.getByRole('button', { name: 'Entrer' }).click();
  await expect(page.getByRole('button', { name: /^Encaisser/ })).toBeVisible();
  // Sans le tutoriel : ses récompenses fausseraient le compte du cash.
  await page.getByRole('button', { name: 'Passer le tutoriel' }).click();
  await page.getByRole('button', { name: 'Oui, passer' }).click();
  await expect(page.getByRole('region', { name: 'Tutoriel' })).toBeHidden();

  // Trouver la commune.
  await page.getByRole('combobox', { name: 'Rechercher une commune' }).fill('Testville');
  await page.getByRole('option', { name: /Testville/ }).click();
  await expect(page.getByRole('heading', { name: 'Testville' })).toBeVisible();

  // L'acheter, avec la confirmation.
  const bouton = page.getByRole('button', { name: /^Acheter pour / });
  const prix = chiffres(await bouton.textContent());
  expect(prix).toBeGreaterThan(0);
  await bouton.click();
  await page.getByRole('button', { name: 'Acheter', exact: true }).click();

  // Elle est à moi, et mon cash a baissé du prix (il remonte ensuite un peu avec le revenu).
  await expect(page.getByText(/Testville est à toi/)).toBeVisible();
  const cash = page.locator('dt:has-text("Cash") + dd');
  const attendu = 50_000 - prix;
  await expect.poll(async () => chiffres(await cash.textContent())).toBeLessThan(attendu + 100);
  expect(chiffres(await cash.textContent())).toBeGreaterThanOrEqual(attendu);

  // Onglet Quêtes : l'appel à projets de la semaine, au-dessus des quêtes du jour.
  // (Dans cet essai : une nouvelle connexion buterait sur la limite par minute des autres essais.)
  await page.getByRole('button', { name: /^Quêtes/ }).click();
  const quetes = page.getByRole('region', { name: 'Quêtes du jour' });
  await expect(quetes.getByRole('region').filter({ hasText: 'Saison jusqu’à lundi' })).toContainText('Revenus : ');
  const projet = quetes.getByRole('region').filter({ hasText: 'Appel à projets de l’État' });
  await expect(projet).toBeVisible();
  await expect(projet.getByText(/^Fin dans /)).toBeVisible();
  await page.screenshot({ path: 'test-results/appel-a-projets.png' });

  // Communauté de communes (docs/05, 5.14) : Testville et 3 voisines prennent 2 places au lieu de 4.
  for (const nom of ['Bloc-Un', 'Bloc-Deux', 'Bloc-Trois']) await acheter(page, nom);
  const communes = page.getByRole('navigation', { name: 'Menu du jeu' }).getByRole('button', { name: /^Communes/ });
  await communes.click();
  await expect(page.getByText('4 / 4 territoires')).toBeVisible();
  await page.getByRole('button', { name: 'Regrouper 4 communes voisines' }).click();
  const creer = page.getByRole('button', { name: 'Créer la communauté' });
  for (const nom of ['Testville', 'Bloc-Un', 'Bloc-Deux']) await page.getByRole('checkbox', { name: nom }).check();
  await expect(creer).toBeDisabled();
  await page.getByRole('checkbox', { name: 'Bloc-Trois' }).check();
  await expect(page.getByText('Elles prendront 2 places au lieu de 4.')).toBeVisible();
  await creer.click();
  await expect(page.getByText('4 communes · 2 / 4 places')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dissoudre' })).toBeVisible();

  // Les 2 places rendues servent : une 5ᵉ commune s'achète.
  await acheter(page, 'Bloc-Quatre');
  await communes.click();
  await expect(page.getByText('5 communes · 3 / 4 places')).toBeVisible();

  // Le nom de mes communes est écrit sur la carte.
  await communes.click();
  await expect(page.locator('.nom-commune', { hasText: 'Bloc-Quatre' })).toBeVisible();
  await expect(page.locator('.nom-commune', { hasText: 'Testville' })).toBeVisible();
  await page.screenshot({ path: 'test-results/noms-communes.png' });

  // Boutique (docs/05, 5.8) : ouverte (025). On donne 170 gemmes dans la base de l'essai.
  const db = ouvrirBase(join(tmpdir(), 'france-tycoon-e2e.sqlite'));
  try {
    const gemmes = db
      .transaction(() => {
        const id = db.prepare("SELECT id FROM users WHERE pseudo = 'Robot Essai'").pluck().get() as number;
        return wallet.apply(db, { userId: id, currency: 'gems', amount: 170, reason: 'admin_adjustment' }).balance;
      })
      .immediate();
    await page.reload();
    await page.getByRole('button', { name: /ouvrir la boutique$/ }).click();
    const boutique = page.getByRole('region', { name: 'Boutique' });
    const objet = (nom: string) => boutique.getByRole('listitem').filter({ hasText: nom });
    const menu = page.getByRole('navigation', { name: 'Menu du jeu' });
    await objet('Boost revenus +10 % (24 h)').getByRole('button', { name: '30 gemmes' }).click();
    await boutique.getByRole('button', { name: 'Acheter', exact: true }).click();
    await expect(objet('Boost revenus +10 % (24 h)').getByText(/^En cours, encore/)).toBeVisible();
    await page.screenshot({ path: 'test-results/boutique.png' });

    // Une fête à Testville : +30 % de revenu ici pendant 24 h, 15 gemmes.
    await page.getByRole('combobox', { name: 'Rechercher une commune' }).fill('Testville');
    await page.getByRole('option', { name: /Testville/ }).click();
    await page.getByRole('button', { name: /^Organiser une fête/ }).click();
    await page.getByRole('button', { name: 'Organiser', exact: true }).click();
    await expect(page.getByText(/^Fête en cours : \+30 %/)).toBeVisible();
    await expect
      .poll(async () => chiffres(await page.locator('dt:has-text("Gemmes") + dd').textContent()))
      .toBe(gemmes - 30 - 15);
    await page.screenshot({ path: 'test-results/fete.png' });

    // Un style : porté tout de suite, le nom de mes communes change sur la carte. Boutique ouverte par son onglet.
    await menu.getByRole('button', { name: 'Boutique', exact: true }).click();
    await objet('Tour Eiffel').getByRole('button', { name: '50 gemmes' }).click();
    await boutique.getByRole('button', { name: 'Acheter', exact: true }).click();
    await expect(boutique.getByText('Porté sur la carte')).toBeVisible();
    await page.getByRole('button', { name: 'Fermer la fenêtre' }).click();
    await expect(page.locator('.nom-commune.style-tour_eiffel', { hasText: 'Testville' })).toBeVisible();
    await page.screenshot({ path: 'test-results/style.png' });

    // Un titre de maire : affiché à côté de mon nom au classement.
    await menu.getByRole('button', { name: 'Boutique', exact: true }).click();
    await objet('Maire bâtisseur').getByRole('button', { name: '20 gemmes' }).click();
    await boutique.getByRole('button', { name: 'Acheter', exact: true }).click();
    await expect(boutique.getByText('Affiché à côté de ton nom')).toBeVisible();
    await menu.getByRole('button', { name: 'Classement', exact: true }).click();
    await expect(page.getByRole('button', { name: /Robot Essai · Maire bâtisseur/ })).toBeVisible();
    await page.screenshot({ path: 'test-results/titre.png' });

    // Mon blason (40 gemmes) : une ancre sur un écu écartelé, planté sur la fiche de Testville.
    await menu.getByRole('button', { name: 'Boutique', exact: true }).click();
    const blason = boutique.getByRole('region', { name: 'Ton blason' });
    await blason.getByRole('button', { name: '40 gemmes' }).click();
    await blason.getByRole('button', { name: 'Écartelé' }).click();
    await blason.getByRole('button', { name: 'Ancre' }).click();
    await page.screenshot({ path: 'test-results/blason-editeur.png' });
    await blason.getByRole('button', { name: 'Créer', exact: true }).click();
    await expect(blason.getByRole('button', { name: 'Modifier' })).toBeVisible();
    await page.getByRole('button', { name: 'Fermer la fenêtre' }).click();
    await page.getByRole('combobox', { name: 'Rechercher une commune' }).fill('Testville');
    await page.getByRole('option', { name: /Testville/ }).click();
    await expect(page.getByRole('img', { name: 'Blason de Robot Essai' })).toBeVisible();
    await page.screenshot({ path: 'test-results/blason.png' });

    // Jumelage (docs/05, 5.15) : Essaibourg est à Rivale ; je propose Testville. Elle accepte (dans la base) : +10 % (moins de 200 km).
    const rivale = db
      .prepare(
        "INSERT INTO users (google_id, email, pseudo) VALUES ('e2e-rivale', 'rivale@e2e.test', 'Rivale') RETURNING id",
      )
      .pluck()
      .get() as number;
    db.prepare("UPDATE territories SET owner_id = ?, acquired_at = 1 WHERE insee_code = '42902'").run(rivale);
    await page.getByRole('combobox', { name: 'Rechercher une commune' }).fill('Essaibourg');
    await page.getByRole('option', { name: /Essaibourg/ }).click();
    await page.getByRole('button', { name: 'Proposer un jumelage' }).click();
    await page.getByRole('combobox', { name: /^Jumeler Essaibourg/ }).selectOption({ label: 'Testville' });
    await expect(page.getByText(/^À \d+ km : \+10 % de revenu pour les deux communes\./)).toBeVisible();
    await page.getByRole('button', { name: 'Proposer', exact: true }).click();
    await expect(page.getByText('Proposition envoyée à Rivale.')).toBeVisible();
    db.prepare("UPDATE territory_twinnings SET status = 'active', accepted_at = unixepoch()").run();
    await page.reload();
    await page.getByRole('combobox', { name: 'Rechercher une commune' }).fill('Testville');
    await page.getByRole('option', { name: /Testville/ }).click();
    await expect(page.getByText(/^Jumelée avec Essaibourg \(Rivale\), à \d+ km : \+10 % de revenu\.$/)).toBeVisible();
    await page.screenshot({ path: 'test-results/jumelage.png' });
    // Essaibourg redevient libre : l'essai admin y force un prix.
    db.prepare("UPDATE territories SET owner_id = NULL, acquired_at = NULL WHERE insee_code = '42902'").run();
    await page.setViewportSize({ width: 375, height: 812 });
    await page.screenshot({ path: 'test-results/dock-telephone.png' });
  } finally {
    fermerBase(db);
  }
});
