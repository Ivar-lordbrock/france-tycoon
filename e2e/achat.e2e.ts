import { expect, type Page, test } from '@playwright/test';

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
});
