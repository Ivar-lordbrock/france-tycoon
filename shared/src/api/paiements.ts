import { z } from 'zod';
import { IDS_PACKS_GEMMES } from '../balance.ts';

// Achat de gemmes en euros (docs/04 § Paiements, docs/05 § 5.8) : Stripe Checkout, coupé sans clés Stripe.

/** GET /payments : la vente en euros est-elle ouverte ? (les packs sont dans `PACKS_GEMMES`). */
export const paiementsEtatSchema = z.object({ enabled: z.boolean() });
export type PaiementsEtat = z.infer<typeof paiementsEtatSchema>;

/** POST /payments/checkout : un pack, et la case de renonciation à la rétractation, cochée. */
export const commandeGemmesCorpsSchema = z.object({
  pack: z.enum(IDS_PACKS_GEMMES),
  /** « Je veux mes gemmes tout de suite et je renonce à mon droit de rétractation » (contenu numérique). */
  waiver: z.literal(true),
});
export type CommandeGemmesCorps = z.infer<typeof commandeGemmesCorpsSchema>;

/** L'adresse de la page de paiement Stripe, où envoyer le joueur. */
export const commandeGemmesReponseSchema = z.object({ url: z.url() });
export type CommandeGemmesReponse = z.infer<typeof commandeGemmesReponseSchema>;
