import { expect, test } from '@playwright/test';

// Communauté de communes (docs/05, 5.14) : 4 communes voisines prennent 2 places au lieu de 4.
test('un joueur regroupe 4 communes voisines, gagne 2 places, puis dissout', async ({ page }) => {
  // Rien vers internet (fond de carte, Google) : l'essai ne dépend que du jeu.
  await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) => route.abort());
  await page.goto('/');
  await page.getByPlaceholder('Ton pseudo').fill('Robot Bloc');
  await page.getByRole('button', { name: 'Entrer' }).click();
  await expect(page.getByRole('button', { name: /^Encaisser/ })).toBeVisible();
  await page.getByRole('button', { name: 'Passer le tutoriel' }).click();
  await page.getByRole('button', { name: 'Oui, passer' }).click();

  for (const nom of ['Bloc-Un', 'Bloc-Deux', 'Bloc-Trois', 'Bloc-Quatre']) {
    await page.getByRole('combobox', { name: 'Rechercher une commune' }).fill(nom);
    await page.getByRole('option', { name: new RegExp(nom) }).click();
    await expect(page.getByRole('heading', { name: nom })).toBeVisible();
    await page.getByRole('button', { name: /^Acheter pour / }).click();
    await page.getByRole('button', { name: 'Acheter', exact: true }).click();
    await expect(page.getByText(`${nom} est à toi`)).toBeVisible();
  }

  // Mes communes : 4 / 4, on coche le carré.
  await page
    .getByRole('navigation', { name: 'Menu du jeu' })
    .getByRole('button', { name: /^Communes/ })
    .click();
  await expect(page.getByText('4 / 4 territoires')).toBeVisible();
  await page.getByRole('button', { name: 'Regrouper 4 communes voisines' }).click();
  const creer = page.getByRole('button', { name: 'Créer la communauté' });
  for (const nom of ['Bloc-Un', 'Bloc-Deux', 'Bloc-Trois']) await page.getByRole('checkbox', { name: nom }).check();
  await expect(creer).toBeDisabled();
  await page.getByRole('checkbox', { name: 'Bloc-Quatre' }).check();
  await expect(page.getByText('Elles prendront 2 places au lieu de 4.')).toBeVisible();
  await creer.click();

  // 2 places rendues : on peut de nouveau acheter.
  await expect(page.getByText('4 communes · 2 / 4 places')).toBeVisible();
  await expect(page.getByText('Communauté de communes de Bloc-Un').first()).toBeVisible();

  await page.getByRole('button', { name: 'Dissoudre' }).click();
  await page.getByRole('button', { name: 'Oui, dissoudre' }).click();
  await expect(page.getByText('4 / 4 territoires')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Regrouper 4 communes voisines' })).toBeVisible();
});
