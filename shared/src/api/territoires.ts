import { z } from 'zod';
import { CATEGORIES_INFRA, PROFILS_SAISON } from '../balance.ts';
import { ZONE_CODES } from '../zones.ts';
import { blasonSchema } from './blason.ts';
import { ETATS_TERRITOIRE } from './carte.ts';
import { CODES_ERREUR } from './erreurs.ts';

// GET /api/v1/territories/:insee : la fiche d'une commune (docs/04-api.md, « Carte »).

/** Code INSEE : 5 caractères, 2A/2B pour la Corse. */
export const inseeParamsSchema = z.object({
  insee: z
    .string()
    .regex(/^\d[\dAB]\d{3}$/i, 'code INSEE attendu (5 caractères)')
    .transform((code) => code.toUpperCase()),
});

const entier = z.number().int();

/** Une communauté de communes (docs/05, 5.14) : son id et son nom (« Communauté de communes de … »). */
export const communauteCourteSchema = z.object({ id: entier.positive(), name: z.string() });
export type CommunauteCourte = z.infer<typeof communauteCourteSchema>;
const raisonsSchema = z.array(z.enum(CODES_ERREUR));

/**
 * Jumelage de la commune (5.15) : en cours ou proposé (une proposition ne se voit que du propriétaire).
 * `incoming` : proposition reçue par le propriétaire de cette commune, qui peut l'accepter.
 */
export const jumelageFicheSchema = z.object({
  id: entier.positive(),
  status: z.enum(['proposed', 'active']),
  /** L'autre commune et son propriétaire (`null` : elle est libre). */
  partner: z.object({ insee: z.string(), name: z.string(), pseudo: z.string().nullable() }),
  incoming: z.boolean(),
  pct: entier.positive(),
  /** Distance entre les deux communes (km, arrondie) : elle fixe le bonus (`pctJumelage`). */
  distanceKm: entier.nonnegative(),
});
export type JumelageFiche = z.infer<typeof jumelageFicheSchema>;

export const ficheCommuneSchema = z.object({
  insee: z.string(),
  name: z.string(),
  department: z.string(),
  zone: z.enum(ZONE_CODES),
  regionType: z.enum(['metropole', 'outre_mer']),
  population: entier.nonnegative(),
  areaKm2: z.number().nullable(),
  /** Profil saisonnier (docs/05, 5.12) ; `null` : ville, la saison ne change rien. */
  seasonProfile: z.enum(PROFILS_SAISON).nullable(),
  /** Sa communauté de communes (5.14), ou `null`. */
  community: communauteCourteSchema.nullable(),
  center: z.object({ lat: z.number(), lng: z.number() }),
  /** Score d'infrastructures I (5.1). */
  infraScore: z.number().nonnegative(),
  /** Équipements comptés, par catégorie (BPE en priorité, OSM sinon ; voir 5.1). */
  equipments: z.array(
    z.object({ category: z.enum(CATEGORIES_INFRA), count: entier.positive(), source: z.enum(['bpe', 'osm']) }),
  ),
  /** V0 : prix d'achat quand la commune est libre. */
  baseValue: entier.positive(),
  /** V_T = V0 + bâtiments + fortifications (5.4). */
  totalValue: entier.positive(),
  incomePerHour: entier.nonnegative(),
  buildingSlots: z.object({ total: entier.positive(), used: entier.nonnegative() }),
  state: z.enum(ETATS_TERRITOIRE),
  owner: z
    .object({
      pseudo: z.string(),
      markerColor: z.string(),
      avatarUrl: z.string().nullable(),
      isMe: z.boolean(),
      /** Blason du propriétaire (5.8), affiché comme drapeau de la commune ; `null` s'il n'en a pas. */
      coatOfArms: blasonSchema.nullable(),
    })
    .nullable(),
  isCapital: z.boolean(),
  /** Fin du bouclier en cours (secondes Unix), `null` s'il n'y en a pas. */
  shieldUntil: entier.nullable(),
  takeover: z.object({ id: entier, endsAt: entier }).nullable(),
  /** Fête locale en cours (boutique, 5.8) : revenu +`pct` % jusqu'à `until` ; seulement pour son propriétaire. */
  festival: z.object({ until: entier, pct: entier }).nullable(),
  twinning: jumelageFicheSchema.nullable(),
  buildings: z.array(
    z.object({
      id: entier,
      typeCode: z.string(),
      name: z.string(),
      level: entier.nonnegative(),
      targetLevel: entier.nullable(),
      worksEndsAt: entier.nullable(),
    }),
  ),
  /**
   * Ce que le joueur connecté peut faire ici ; les raisons sont des codes d'erreur de l'API.
   * Les raisons d'OPA sont celles du devis (`GET /territories/:insee/takeover-quote`).
   */
  actions: z.object({
    canBuy: z.boolean(),
    buyPrice: entier.positive().nullable(),
    buyReasons: raisonsSchema,
    /** Vente à l'État (70 % de la valeur totale, bâtiments détruits) : seulement sa propre commune. */
    canSell: z.boolean(),
    /** `null` si la commune n'est pas au joueur connecté. */
    sellPrice: entier.nonnegative().nullable(),
    sellReasons: raisonsSchema,
    canTakeover: z.boolean(),
    takeoverReasons: raisonsSchema,
    /** Prix en gemmes pour faire de ma commune ma capitale ; `null` si ce n.est pas possible ici (pas à moi, déjà ma capitale, pas de siège social). */
    capitalMoveCost: entier.nonnegative().nullable(),
  }),
});
export type FicheCommune = z.infer<typeof ficheCommuneSchema>;

// POST /twinnings — proposer de jumeler une de mes communes (`from`) avec celle d'un autre joueur (`to`) ;
// POST /twinnings/:id/accept — accepter ; DELETE /twinnings/:id — refuser, annuler ou rompre (5.15)

export const proposerJumelageCorpsSchema = z.object({
  from: inseeParamsSchema.shape.insee,
  to: inseeParamsSchema.shape.insee,
});
export type ProposerJumelageCorps = z.infer<typeof proposerJumelageCorpsSchema>;
export const jumelageParamsSchema = z.object({ id: z.coerce.number().int().positive() });
export const jumelageReponseSchema = z.object({
  id: entier.positive(),
  status: z.enum(['proposed', 'active']),
  /** Bonus de revenu pour les deux communes (selon la distance). */
  pct: entier.positive(),
});
export type JumelageReponse = z.infer<typeof jumelageReponseSchema>;
