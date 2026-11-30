import { z } from 'zod';
import { SORTES_FETE } from '../balance.ts';
import { blasonSchema } from './blason.ts';
import { portefeuilleSchema } from './economie.ts';

// Boutique (docs/04 § Boutique, docs/05 § 5.8) : du confort ou du style, jamais la victoire.

const entier = z.number().int();

/** Familles d'objets (`shop_items.kind`). */
export const SORTES_OBJET = ['marker_skin', 'build_queue_slot', 'income_boost', 'territory_slot', 'title'] as const;
export type SorteObjet = (typeof SORTES_OBJET)[number];

// GET /shop/items : la boutique est fermée tant qu'aucun objet n'est en vente (liste vide).

export const objetBoutiqueSchema = z.object({
  sku: z.string(),
  name: z.string(),
  kind: z.enum(SORTES_OBJET),
  /** Prix en gemmes, `null` si l'objet ne s'achète pas en gemmes. */
  priceGems: entier.positive().nullable(),
  /** Prix en ₮, `null` si l'objet ne s'achète pas en ₮. */
  priceCash: entier.positive().nullable(),
  /** Durée de l'effet en secondes ; `null` = pour toujours. */
  durationSeconds: entier.positive().nullable(),
  /** Nombre d'achats permis par joueur ; `null` = sans limite. */
  maxPerUser: entier.positive().nullable(),
  /** Combien j'en ai déjà acheté (0 sans connexion). */
  owned: entier.nonnegative(),
  /** Fin de l'effet en cours (boost), sinon `null`. */
  activeUntil: entier.nullable(),
  /** Style sur la carte (`marker_skin`) : `tour_eiffel`, `phare_breton`, `case_creole` ; sinon `null`. */
  skin: z.string().nullable(),
  /** Titre de maire (`title`), affiché à côté du pseudo ; sinon `null`. */
  title: z.string().nullable(),
  /** Style ou titre porté en ce moment (un de chaque à la fois). */
  equipped: z.boolean(),
});
export type ObjetBoutique = z.infer<typeof objetBoutiqueSchema>;

export const boutiqueReponseSchema = z.object({ items: z.array(objetBoutiqueSchema) });
export type BoutiqueReponse = z.infer<typeof boutiqueReponseSchema>;

// POST /shop/purchase

export const achatBoutiqueCorpsSchema = z.object({
  sku: z.string().min(1).max(64),
  currency: z.enum(['gems', 'cash']),
});
export type AchatBoutiqueCorps = z.infer<typeof achatBoutiqueCorpsSchema>;

// POST /shop/festival — une fête dans une de mes communes ; POST /shop/speedup — finir un de mes chantiers

export const feteCorpsSchema = z.object({ insee: z.string().length(5), kind: z.enum(SORTES_FETE).default('locale') });
export type FeteCorps = z.infer<typeof feteCorpsSchema>;
export const accelerationCorpsSchema = z.object({ buildingId: entier.positive() });
export type AccelerationCorps = z.infer<typeof accelerationCorpsSchema>;
export const portefeuilleReponseSchema = z.object({ wallet: portefeuilleSchema });
export type PortefeuilleReponse = z.infer<typeof portefeuilleReponseSchema>;

// POST /shop/equip — porter un de mes styles (ou titres), ou aucun (`null`)

export const equiperCorpsSchema = z.object({
  sku: z.string().min(1).max(64).nullable(),
  kind: z.enum(['marker_skin', 'title']).default('marker_skin'),
});
export type EquiperCorps = z.infer<typeof equiperCorpsSchema>;

// PUT /shop/coat-of-arms — créer (payant la première fois) ou modifier mon blason

export const blasonReponseSchema = z.object({ coatOfArms: blasonSchema, wallet: portefeuilleSchema });
export type BlasonReponse = z.infer<typeof blasonReponseSchema>;

export const achatBoutiqueReponseSchema = z.object({ item: objetBoutiqueSchema, wallet: portefeuilleSchema });
export type AchatBoutiqueReponse = z.infer<typeof achatBoutiqueReponseSchema>;

// Dashboard (admins) : GET /admin/shop — ventes par objet ; PATCH /admin/shop/:sku — en vente, prix à chaud

export const ligneBoutiqueAdminSchema = z.object({
  sku: z.string(),
  name: z.string(),
  kind: z.enum(SORTES_OBJET),
  priceGems: entier.positive().nullable(),
  priceCash: entier.positive().nullable(),
  isActive: z.boolean(),
  /** Achats faits en boutique. */
  sold: entier.nonnegative(),
  gemsSpent: entier.nonnegative(),
  cashSpent: entier.nonnegative(),
});
export type LigneBoutiqueAdmin = z.infer<typeof ligneBoutiqueAdminSchema>;

const totalSchema = z.object({ count: entier.nonnegative(), gems: entier.nonnegative() });
export const boutiqueAdminReponseSchema = z.object({
  items: z.array(ligneBoutiqueAdminSchema),
  /** Fêtes locales et accélérations de chantier (hors `shop_items`). */
  festivals: totalSchema,
  speedups: totalSchema,
});
export type BoutiqueAdminReponse = z.infer<typeof boutiqueAdminReponseSchema>;

export const skuParamsSchema = z.object({ sku: z.string().min(1).max(64) });
export const majObjetAdminCorpsSchema = z
  .object({
    isActive: z.boolean().optional(),
    priceGems: entier.positive().max(100_000).nullable().optional(),
    priceCash: entier.positive().max(1_000_000_000).nullable().optional(),
  })
  .refine((c) => Object.keys(c).length > 0, { message: 'Rien à changer.' });
export type MajObjetAdminCorps = z.infer<typeof majObjetAdminCorpsSchema>;
