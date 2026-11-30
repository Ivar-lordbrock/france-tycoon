import {
  ACCELERATION_MAX_S,
  type AchatBoutiqueReponse,
  BLASON_PRIX_GEMMES,
  type Blason,
  type BlasonReponse,
  FETES,
  type ObjetBoutique,
  type Portefeuille,
  type PortefeuilleReponse,
  type ProfilSaison,
  pctFeteSorte,
  pctSaison,
  prixAcceleration,
  type SorteFete,
  type SorteObjet,
  saisonDeLaSemaine,
  semaineParis,
} from '@france-tycoon/shared';
import type { Base } from '../../db/connexion.ts';
import { ErreurMetier } from '../../erreurs.ts';
import { creerRecalculLimite } from '../buildings/limites.ts';
import { creerEncaisseur, SAISONS_ACTIVES } from '../income/revenus.ts';
import { mouvementDejaFait } from '../wallet/idempotence.ts';
import { type Devise, wallet } from '../wallet/wallet.ts';

/** Ce qui se porte : un style sur la carte, un titre à côté du pseudo. */
type Portable = 'marker_skin' | 'title';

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
  skin?: string;
  title?: string;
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
  const mesObjets = db.prepare<
    [number, number],
    { shopItemId: number; owned: number; activeUntil: number | null; equipped: number }
  >(`
    SELECT shop_item_id AS shopItemId, count(*) AS owned, max(CASE WHEN expires_at > ? THEN expires_at END) AS activeUntil,
      max(is_equipped) AS equipped
    FROM user_items WHERE user_id = ? GROUP BY shop_item_id`);
  const retirerStyles = db.prepare<[number, Portable]>(`
    UPDATE user_items SET is_equipped = 0
    WHERE user_id = ? AND is_equipped = 1 AND shop_item_id IN (SELECT id FROM shop_items WHERE kind = ?)`);
  const monStyle = db
    .prepare<[number, string, Portable], number>(`
      SELECT ui.id FROM user_items AS ui JOIN shop_items AS si ON si.id = ui.shop_item_id
      WHERE ui.user_id = ? AND si.sku = ? AND si.kind = ? LIMIT 1`)
    .pluck();
  const porter = db.prepare<[number]>('UPDATE user_items SET is_equipped = 1 WHERE id = ?');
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
  const ouverte = db.prepare<[], number>('SELECT 1 FROM shop_items WHERE is_active = 1 LIMIT 1').pluck();
  const commune = db.prepare<
    [string],
    { id: number; ownerId: number | null; profil: ProfilSaison | null; communityId: number | null }
  >(
    'SELECT id, owner_id AS ownerId, season_profile AS profil, community_id AS communityId FROM territories WHERE insee_code = ?',
  );
  const communaute = db.prepare<[number], { id: number; ownerId: number | null; profil: ProfilSaison | null }>(
    'SELECT id, owner_id AS ownerId, season_profile AS profil FROM territories WHERE community_id = ? ORDER BY id',
  );
  const monBlason = db.prepare<[number], string | null>('SELECT coat_of_arms FROM users WHERE id = ?').pluck();
  const poserBlason = db.prepare<[string, number]>(
    'UPDATE users SET coat_of_arms = ?, updated_at = unixepoch() WHERE id = ?',
  );
  const feteEnCours = db
    .prepare<[number, number], number | null>(
      'SELECT max(ends_at) FROM territory_festivals WHERE territory_id = ? AND ends_at > ?',
    )
    .pluck();
  const ajouterFete = db
    .prepare<[number, number, number, number, number, number], number>(`
      INSERT INTO territory_festivals (territory_id, user_id, income_pct, starts_at, ends_at, gems_paid)
      VALUES (?, ?, ?, ?, ?, ?) RETURNING id`)
    .pluck();
  const chantier = db.prepare<[number], { ownerId: number | null; finit: number | null }>(`
    SELECT t.owner_id AS ownerId, b.works_ends_at AS finit
    FROM buildings AS b JOIN territories AS t ON t.id = b.territory_id
    WHERE b.id = ? AND b.target_level IS NOT NULL`);
  const finirMaintenant = db.prepare<[number, number]>('UPDATE buildings SET works_ends_at = ? WHERE id = ?');

  function exigerOuverte() {
    if (!ouverte.get()) throw new ErreurMetier('SHOP_ITEM_UNAVAILABLE', 404, 'La boutique est fermée.');
  }

  function lirePortefeuille(moi: number): Portefeuille {
    const p = portefeuille.get(moi);
    if (!p) throw new Error(`Joueur inconnu : ${moi}`);
    return p;
  }

  function catalogue(moi: number | null, maintenant: number): ObjetBoutique[] {
    const miens = new Map(moi === null ? [] : mesObjets.all(maintenant, moi).map((m) => [m.shopItemId, m]));
    const liste = objets.all();
    // Un effet à durée bloque toute sa famille : boost de 24 h en cours, le boost de 7 jours attend aussi.
    const enCours = (sorte: SorteObjet): number | null => {
      const fins = liste
        .filter((x) => x.kind === sorte && x.durationSeconds !== null)
        .map((x) => miens.get(x.id)?.activeUntil ?? null)
        .filter((fin): fin is number => fin !== null);
      return fins.length > 0 ? Math.max(...fins) : null;
    };
    return liste.map(({ id, effect, ...o }) => ({
      ...o,
      skin: o.kind === 'marker_skin' ? ((JSON.parse(effect) as Effet).skin ?? null) : null,
      title: o.kind === 'title' ? ((JSON.parse(effect) as Effet).title ?? null) : null,
      owned: miens.get(id)?.owned ?? 0,
      activeUntil: o.durationSeconds !== null ? enCours(o.kind) : (miens.get(id)?.activeUntil ?? null),
      equipped: miens.get(id)?.equipped === 1,
    }));
  }

  /** Un seul style et un seul titre portés à la fois ; `null` : plus aucun. Vus par tous (carte, classement). */
  function porterStyle(moi: number, sku: string | null, sorte: Portable = 'marker_skin') {
    retirerStyles.run(moi, sorte);
    if (sku === null) return;
    const id = monStyle.get(moi, sku, sorte);
    if (!id) {
      throw new ErreurMetier(
        'SHOP_ITEM_UNAVAILABLE',
        404,
        sorte === 'title' ? 'Tu n’as pas ce titre.' : 'Tu n’as pas ce style.',
      );
    }
    porter.run(id);
  }

  /** POST /shop/equip : porter un de mes styles ou titres (ou aucun). Marche même boutique fermée. */
  function equiper(moi: number, sku: string | null, sorte: Portable, maintenant: number): ObjetBoutique[] {
    db.transaction(() => porterStyle(moi, sku, sorte)).immediate();
    return catalogue(moi, maintenant);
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
      // Un style ou un titre acheté se porte tout de suite.
      if (o.kind === 'marker_skin' || o.kind === 'title') porterStyle(moi, o.sku, o.kind);
    }).immediate();

    const item = catalogue(moi, maintenant).find((x) => x.sku === sku);
    const wallet_ = portefeuille.get(moi);
    if (!item || !wallet_) throw new Error(`Achat de ${sku} : objet ou joueur disparu`);
    return { item, wallet: wallet_ };
  }

  /**
   * POST /shop/festival : une fête dans une de mes communes (FETES), une à la fois par commune.
   * L'intercommunale couvre toutes les communes de sa communauté ; le marché de Noël, seulement la semaine d'hiver.
   */
  function organiserFete(
    moi: number,
    insee: string,
    sorte: SorteFete,
    maintenant: number,
    cle?: string,
  ): PortefeuilleReponse {
    db.transaction(() => {
      exigerOuverte();
      encaisser(moi, maintenant); // encaisse d'abord : la fête ne compte qu'à partir de maintenant
      if (mouvementDejaFait(db, cle)) return;
      const c = commune.get(insee);
      if (!c) throw new ErreurMetier('TERRITORY_NOT_FOUND', 404, `Aucune commune française avec le code ${insee}.`);
      if (c.ownerId !== moi) throw new ErreurMetier('FORBIDDEN', 403, 'Cette commune n’est pas à toi.');
      const saisonDuJeu = saisonDeLaSemaine(semaineParis(maintenant));
      if (sorte === 'noel' && saisonDuJeu !== 'hiver') {
        throw new ErreurMetier('SHOP_ITEM_UNAVAILABLE', 409, 'Le marché de Noël n’a lieu qu’en hiver.');
      }
      let lieux = [c];
      if (sorte === 'intercommunale') {
        if (c.communityId === null) {
          throw new ErreurMetier('SHOP_ITEM_UNAVAILABLE', 409, 'Cette commune n’est pas dans une communauté.');
        }
        lieux = communaute.all(c.communityId).map((l) => ({ ...l, communityId: c.communityId }));
      }
      for (const l of lieux) {
        const fin = feteEnCours.get(l.id, maintenant);
        if (fin) throw new ErreurMetier('SHOP_LIMIT_REACHED', 409, 'Une fête a déjà lieu ici.', { activeUntil: fin });
      }
      const { prix, dureeS } = FETES[sorte];
      // Le prix est noté sur la première commune, 0 sur les autres : une seule vente.
      const ids = lieux.map((l, i) => {
        const saison = SAISONS_ACTIVES ? pctSaison(l.profil, saisonDuJeu) : 100;
        const pct = pctFeteSorte(sorte, saison, l.profil);
        return ajouterFete.get(l.id, moi, pct, maintenant, maintenant + dureeS, i === 0 ? prix : 0) as number;
      });
      wallet.apply(db, {
        userId: moi,
        currency: 'gems',
        amount: -prix,
        reason: 'shop_purchase',
        ref: { type: 'territory_festival', id: ids[0] ?? 0 },
        idempotencyKey: cle,
        metadata: { insee, festival: sorte },
      });
    }).immediate();
    return { wallet: lirePortefeuille(moi) };
  }

  /** POST /shop/speedup : finit tout de suite un de mes chantiers, s'il reste au plus 2 h (5.8). */
  function accelerer(moi: number, buildingId: number, maintenant: number, cle?: string): PortefeuilleReponse {
    db.transaction(() => {
      exigerOuverte();
      encaisser(moi, maintenant); // encaisse d'abord : le revenu jusqu'à maintenant est au niveau d'avant
      if (mouvementDejaFait(db, cle)) return;
      const c = chantier.get(buildingId);
      if (!c || c.ownerId !== moi || c.finit === null || c.finit <= maintenant) {
        throw new ErreurMetier('NO_WORKS_IN_PROGRESS', 409, 'Pas de chantier en cours ici.');
      }
      const reste = c.finit - maintenant;
      if (reste > ACCELERATION_MAX_S) {
        throw new ErreurMetier(
          'SHOP_LIMIT_REACHED',
          409,
          'On accélère seulement les 2 dernières heures d’un chantier.',
          {
            availableAt: c.finit - ACCELERATION_MAX_S,
          },
        );
      }
      wallet.apply(db, {
        userId: moi,
        currency: 'gems',
        amount: -prixAcceleration(reste),
        reason: 'shop_purchase',
        ref: { type: 'building', id: buildingId },
        idempotencyKey: cle,
        metadata: { speedup: reste },
      });
      finirMaintenant.run(maintenant, buildingId);
      encaisser(moi, maintenant); // termine le chantier : niveau, message, quêtes, limite de territoires
    }).immediate();
    return { wallet: lirePortefeuille(moi) };
  }

  /** PUT /shop/coat-of-arms : mon blason, payé la première fois (boutique ouverte), modifiable ensuite sans frais. */
  function poserMonBlason(moi: number, blason: Blason, maintenant: number, cle?: string): BlasonReponse {
    db.transaction(() => {
      if (mouvementDejaFait(db, cle)) return;
      if (monBlason.get(moi) === null) {
        exigerOuverte();
        encaisser(moi, maintenant);
        wallet.apply(db, {
          userId: moi,
          currency: 'gems',
          amount: -BLASON_PRIX_GEMMES,
          reason: 'shop_purchase',
          ref: { type: 'user', id: moi },
          idempotencyKey: cle,
          metadata: { coatOfArms: true },
        });
      }
      poserBlason.run(JSON.stringify(blason), moi);
    }).immediate();
    return { coatOfArms: blason, wallet: lirePortefeuille(moi) };
  }

  return { catalogue, acheter, equiper, organiserFete, accelerer, poserMonBlason };
}
