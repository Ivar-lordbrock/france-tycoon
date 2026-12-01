import { z } from 'zod';
import { pseudoSchema } from './auth.ts';

// Parrainage (docs/05 § 5.16) : GET /me/referral, POST /me/referral.

const compte = z.number().int().nonnegative();

/** Mon parrainage : mon parrain (si j'en ai un) et mes filleuls. */
export const parrainageReponseSchema = z.object({
  /** Pseudo de mon parrain, `null` si je n'en ai pas. */
  referrer: z.string().nullable(),
  /** Jusqu'à quand je peux encore choisir mon parrain (secondes Unix) : 7 jours après mon inscription. */
  chooseUntil: z.number().int(),
  /** Vrai quand j'ai reçu mes gemmes de filleul (j'ai eu mes 3 communes). */
  rewarded: z.boolean(),
  /** Mes filleuls : tous, et ceux qui m'ont déjà rapporté des gemmes. */
  referees: compte,
  rewardedReferees: compte,
});
export type ParrainageReponse = z.infer<typeof parrainageReponseSchema>;

/** POST /me/referral : le pseudo du joueur qui m'a invité. */
export const choisirParrainCorpsSchema = z.object({ pseudo: pseudoSchema });
export type ChoisirParrainCorps = z.infer<typeof choisirParrainCorpsSchema>;
