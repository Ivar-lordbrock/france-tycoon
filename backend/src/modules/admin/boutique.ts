import {
  type BoutiqueAdminReponse,
  boutiqueAdminReponseSchema,
  type LigneBoutiqueAdmin,
  majObjetAdminCorpsSchema,
  skuParamsSchema,
} from '@france-tycoon/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { ErreurMetier } from '../../erreurs.ts';
import { acteurDe, creerAudit, exigerAdmin } from './audit.ts';

type LigneBrute = Omit<LigneBoutiqueAdmin, 'isActive'> & { isActive: number };

/** Boutique dans le dashboard (docs/05 § 5.8) : ventes pour l'équipe ; en vente et prix à chaud pour les admins. */
export const routesAdminBoutique: FastifyPluginAsyncZod = async (app) => {
  const db = app.db;
  const auditer = creerAudit(db);
  const lignes = db.prepare<[], LigneBrute>(`
    SELECT si.sku, si.name, si.kind, si.price_gems AS priceGems, si.price_cash AS priceCash, si.is_active AS isActive,
      count(ui.id) AS sold,
      coalesce(sum(CASE WHEN wt.currency = 'gems' THEN -wt.amount END), 0) AS gemsSpent,
      coalesce(sum(CASE WHEN wt.currency = 'cash' THEN -wt.amount END), 0) AS cashSpent
    FROM shop_items AS si
    LEFT JOIN user_items AS ui ON ui.shop_item_id = si.id AND ui.source = 'shop'
    LEFT JOIN wallet_transactions AS wt
      ON wt.reason = 'shop_purchase' AND wt.ref_type = 'user_item' AND wt.ref_id = ui.id
    GROUP BY si.id ORDER BY si.id`);
  const fetes = db.prepare<[], { count: number; gems: number }>(
    // Une fête intercommunale fait une ligne par commune, payée sur la première seulement : on compte les ventes.
    'SELECT count(*) FILTER (WHERE gems_paid > 0) AS count, coalesce(sum(gems_paid), 0) AS gems FROM territory_festivals',
  );
  const accelerations = db.prepare<[], { count: number; gems: number }>(`
    SELECT count(*) AS count, coalesce(-sum(amount), 0) AS gems
    FROM wallet_transactions WHERE reason = 'shop_purchase' AND ref_type = 'building'`);

  const lire = (): BoutiqueAdminReponse => ({
    items: lignes.all().map((l) => ({ ...l, isActive: l.isActive === 1 })),
    festivals: fetes.get() ?? { count: 0, gems: 0 },
    speedups: accelerations.get() ?? { count: 0, gems: 0 },
  });

  app.get('/shop', { schema: { response: { 200: boutiqueAdminReponseSchema } } }, (req) => {
    acteurDe(req);
    return lire();
  });

  const objet = db.prepare<[string], { isActive: number; priceGems: number | null; priceCash: number | null }>(
    'SELECT is_active AS isActive, price_gems AS priceGems, price_cash AS priceCash FROM shop_items WHERE sku = ?',
  );
  const maj = db.prepare<[number, number | null, number | null, string]>(
    'UPDATE shop_items SET is_active = ?, price_gems = ?, price_cash = ? WHERE sku = ?',
  );

  app.patch('/shop/:sku', { schema: { params: skuParamsSchema, body: majObjetAdminCorpsSchema } }, (req, reply) => {
    const acteur = exigerAdmin(req);
    const { sku } = req.params;
    db.transaction(() => {
      const avant = objet.get(sku);
      if (!avant) throw new ErreurMetier('NOT_FOUND', 404, 'Objet introuvable.');
      const apres = {
        isActive: req.body.isActive === undefined ? avant.isActive : Number(req.body.isActive),
        priceGems: req.body.priceGems === undefined ? avant.priceGems : req.body.priceGems,
        priceCash: req.body.priceCash === undefined ? avant.priceCash : req.body.priceCash,
      };
      if (apres.priceGems === null && apres.priceCash === null) {
        throw new ErreurMetier('VALIDATION_ERROR', 400, 'Il faut au moins un prix, en gemmes ou en ₮.');
      }
      maj.run(apres.isActive, apres.priceGems, apres.priceCash, sku);
      auditer(acteur, { action: 'shop.item', cible: { type: 'shop_item', id: sku }, avant, apres });
    }).immediate();
    return reply.code(204).send();
  });
};
