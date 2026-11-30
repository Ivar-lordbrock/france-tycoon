import type { AchatBoutiqueReponse, ObjetBoutique, Portefeuille, SorteObjet } from '@france-tycoon/shared';
import type { Base } from '../../db/connexion.ts';
import { ErreurMetier } from '../../erreurs.ts';
import { creerRecalculLimite } from '../buildings/limites.ts';
import { creerEncaisseur } from '../income/revenus.ts';
import { mouvementDejaFait } from '../wallet/idempotence.ts';
import { type Devise, wallet } from '../wallet/wallet.ts';

interface LigneObjet {
  id: number;
  sku: string;
  name: string;
  kind: SorteObjet;
  priceGems: number | null;
  priceCash: number | null;
  durationSeconds: number | null;
  maxPerUser: number | null;
  effect: string;
}

interface Effet {
  build_queue_slots?: number;
  territory_slots?: number;
}

/**
 * Boutique (docs/05 § 5.8) : les objets `is_active = 1` de `shop_items`, payés en gemmes ou en ₮.
 * Fermée tant qu'aucun objet n'est en vente. Le boost de revenu est lu par le calendrier du joueur.
 */
export function creerBoutique(db: Base) {
  const objets = db.prepare<[], LigneObjet>(`
    SELECT id, sku, name, kind, price_gems AS priceGems, price_cash AS priceCash,
      duration_seconds AS durationSeconds, max_per_user AS maxPerUser, effect
    FROM shop_items WHERE is_active = 1 ORDER BY id`);
  const mesObjets = db.prepare<[number, number], { shopItemId: number; owned: number; activeUntil: number | null }>(`
    SELECT shop_item_id AS shopItemId, count(*) AS owned, max(CASE WHEN expires_at > ? THEN expires_at END) AS activeUntil
    FROM user_items WHERE user_id = ? GROUP BY shop_item_id`);
  const effetEnCours = db
    .prepare<[number, string, number], number | null>(`
      SELECT max(ui.expires_at) FROM user_items AS ui JOIN shop_items AS si ON si.id = ui.shop_item_id
      WHERE ui.user_id = ? AND si.kind = ? AND ui.expires_at > ?`)
    .pluck();
  const ajouter = db
    .prepare<[number, number, number, number | null], number>(`
      INSERT INTO user_items (user_id, shop_item_id, acquired_at, expires_at, source)
      VALUES (?, ?, ?, ?, 'shop') RETURNING id`)
    .pluck();
  const plusDeFiles = db.prepare<[number, number]>(
    'UPDATE users SET build_queue_slots = build_queue_slots + ?, updated_at = unixepoch() WHERE id = ?',
  );
  const plusDePlaces = db.prepare<[number, number]>(
    'UPDATE users SET extra_territory_slots = extra_territory_slots + ?, updated_at = unixepoch() WHERE id = ?',
  );
  const portefeuille = db.prepare<[number], Portefeuille>(
    'SELECT cash, premium_currency AS gems FROM users WHERE id = ?',
  );
  const encaisser = creerEncaisseur(db);
  const recalculerLimite = creerRecalculLimite(db);

  function catalogue(moi: number | null, maintenant: number): ObjetBoutique[] {
    const miens = new Map(moi === null ? [] : mesObjets.all(maintenant, moi).map((m) => [m.shopItemId, m]));
    return objets.all().map(({ id, effect: _effet, ...o }) => ({
      ...o,
      owned: miens.get(id)?.owned ?? 0,
      activeUntil: miens.get(id)?.activeUntil ?? null,
    }));
  }

  /** POST /shop/purchase : encaisse d'abord, vérifie limite et effet en cours, paie, puis applique l'effet. */
  function acheter(moi: number, sku: string, devise: Devise, maintenant: number, cle?: string): AchatBoutiqueReponse {
    db.transaction(() => {
      encaisser(moi, maintenant);
      if (mouvementDejaFait(db, cle)) return; // déjà payé avec cette clé : on renvoie l'état actuel
      const o = objets.all().find((x) => x.sku === sku);
      if (!o) throw new ErreurMetier('SHOP_ITEM_UNAVAILABLE', 404, 'Cet objet n’est pas en vente.');
      const prix = devise === 'gems' ? o.priceGems : o.priceCash;
      if (prix === null) {
        const message = devise === 'gems' ? 'Cet objet ne s’achète pas en gemmes.' : 'Cet objet ne s’achète pas en ₮.';
        throw new ErreurMetier('SHOP_ITEM_UNAVAILABLE', 409, message);
      }
      const owned = mesObjets.all(maintenant, moi).find((m) => m.shopItemId === o.id)?.owned ?? 0;
      if (o.maxPerUser !== null && owned >= o.maxPerUser) {
        throw new ErreurMetier('SHOP_LIMIT_REACHED', 409, 'Tu as déjà cet objet.');
      }
      if (o.durationSeconds !== null) {
        const fin = effetEnCours.get(moi, o.kind, maintenant);
        if (fin)
          throw new ErreurMetier('SHOP_LIMIT_REACHED', 409, 'Ton effet en cours n’est pas fini.', { activeUntil: fin });
      }

      const fin = o.durationSeconds === null ? null : maintenant + o.durationSeconds;
      const objetId = ajouter.get(moi, o.id, maintenant, fin) as number;
      // Le manque de gemmes ou de ₮ est signalé par wallet.apply, avec la somme qui manque.
      wallet.apply(db, {
        userId: moi,
        currency: devise,
        amount: -prix,
        reason: 'shop_purchase',
        ref: { type: 'user_item', id: objetId },
        idempotencyKey: cle,
        metadata: { sku },
      });
      const effet = JSON.parse(o.effect) as Effet;
      if (o.kind === 'build_queue_slot') plusDeFiles.run(effet.build_queue_slots ?? 1, moi);
      if (o.kind === 'territory_slot') {
        plusDePlaces.run(effet.territory_slots ?? 1, moi);
        recalculerLimite(moi);
      }
    }).immediate();

    const item = catalogue(moi, maintenant).find((x) => x.sku === sku);
    const wallet_ = portefeuille.get(moi);
    if (!item || !wallet_) throw new Error(`Achat de ${sku} : objet ou joueur disparu`);
    return { item, wallet: wallet_ };
  }

  return { catalogue, acheter };
}
