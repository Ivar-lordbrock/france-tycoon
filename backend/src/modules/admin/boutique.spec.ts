import { boutiqueAdminReponseSchema, boutiqueReponseSchema } from '@france-tycoon/shared';
import { describe, expect, it } from 'vitest';
import { type App, construireApp } from '../../app.ts';
import { baseDeTest, connecter } from '../../outils-test/base.ts';

/** « Chef » admin d'office, « Modo » modérateur, Alice joueuse avec 100 gemmes. */
async function partie() {
  const db = baseDeTest();
  const app = construireApp({ db, auth: { devLogin: true }, adminEmails: ['chef@dev.invalid'] });
  const chef = await connecter(app, 'Chef');
  const modo = await connecter(app, 'Modo');
  const alice = await connecter(app, 'Alice');
  db.prepare("INSERT INTO staff_roles (user_id, role) VALUES (?, 'moderator')").run(modo.id);
  db.prepare('UPDATE users SET premium_currency = 100 WHERE id = ?').run(alice.id);
  return { app, chef, modo, alice };
}

const appel = (app: App, cookie: string, method: 'GET' | 'POST' | 'PATCH', url: string, payload?: object) =>
  app.inject({ method, url: `/api/v1/${url}`, headers: { cookie }, ...(payload ? { payload } : {}) });

describe('dashboard /admin : boutique', () => {
  it('l’admin met un objet en vente et change son prix ; le modérateur lit seulement ; tout est audité', async () => {
    const { app, chef, modo, alice } = await partie();
    expect((await appel(app, alice.cookie, 'GET', 'admin/shop')).statusCode).toBe(403);
    app.db.exec('UPDATE shop_items SET is_active = 0'); // repartir de la boutique fermée (025 l'ouvre)
    const vue = boutiqueAdminReponseSchema.parse((await appel(app, modo.cookie, 'GET', 'admin/shop')).json());
    expect(vue.items.every((o) => !o.isActive && o.sold === 0)).toBe(true);
    expect(vue.festivals).toEqual({ count: 0, gems: 0 });
    expect(
      (await appel(app, modo.cookie, 'PATCH', 'admin/shop/boost_revenu_10_24h', { isActive: true })).statusCode,
    ).toBe(403);

    const boost = { isActive: true, priceGems: 25 };
    expect((await appel(app, chef.cookie, 'PATCH', 'admin/shop/boost_revenu_10_24h', boost)).statusCode).toBe(204);
    const enVente = boutiqueReponseSchema.parse((await appel(app, alice.cookie, 'GET', 'shop/items')).json());
    expect(enVente.items.map((o) => [o.sku, o.priceGems])).toEqual([['boost_revenu_10_24h', 25]]);

    await appel(app, alice.cookie, 'POST', 'shop/purchase', { sku: 'boost_revenu_10_24h', currency: 'gems' });
    const apres = boutiqueAdminReponseSchema.parse((await appel(app, chef.cookie, 'GET', 'admin/shop')).json());
    expect(apres.items.find((o) => o.sku === 'boost_revenu_10_24h')).toMatchObject({ sold: 1, gemsSpent: 25 });

    // Pas d'objet sans prix ; objet inconnu.
    const sansPrix = await appel(app, chef.cookie, 'PATCH', 'admin/shop/boost_revenu_10_24h', { priceGems: null });
    expect(sansPrix.json().error.code).toBe('VALIDATION_ERROR');
    expect((await appel(app, chef.cookie, 'PATCH', 'admin/shop/rien', { isActive: true })).statusCode).toBe(404);
    expect(app.db.prepare("SELECT count(*) FROM admin_audit WHERE action = 'shop.item'").pluck().get()).toBe(1);
  });
});
