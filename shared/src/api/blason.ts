import { z } from 'zod';

// Blason du joueur (docs/05 § 5.8) : un écu, une partition, deux émaux, un meuble. Purement décoratif.

/** Partitions de l'écu : plein, coupé (haut/bas), parti (gauche/droite), tranché (en diagonale), écartelé (4 quartiers). */
export const PARTITIONS_BLASON = ['plein', 'coupe', 'parti', 'tranche', 'ecartele'] as const;
/** Émaux (couleurs) de l'héraldique. */
export const EMAUX_BLASON = ['or', 'argent', 'gueules', 'azur', 'sinople', 'sable', 'pourpre'] as const;
/** Meubles (le dessin au centre). */
export const MEUBLES_BLASON = [
  'aucun',
  'coq',
  'lion',
  'fleur_de_lys',
  'cerf',
  'ancre',
  'etoile',
  'tour',
  'epi',
  'couronne',
  'arbre',
  'poisson',
  'grappe',
  'montagne',
  'abeille',
] as const;

export const blasonSchema = z.object({
  partition: z.enum(PARTITIONS_BLASON),
  /** Premier et second émail ; le second ne sert pas pour un écu plein. */
  colors: z.tuple([z.enum(EMAUX_BLASON), z.enum(EMAUX_BLASON)]),
  charge: z.enum(MEUBLES_BLASON),
});
export type Blason = z.infer<typeof blasonSchema>;

/** Le blason gardé en base (`users.coat_of_arms`, JSON), `null` s'il n'y en a pas ou s'il est illisible. */
export function lireBlason(json: string | null): Blason | null {
  if (json === null) return null;
  const r = blasonSchema.safeParse(JSON.parse(json));
  return r.success ? r.data : null;
}
