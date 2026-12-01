import { createHmac, timingSafeEqual } from 'node:crypto';

// Stripe sans bibliothèque : deux appels suffisent (docs/04 § Paiements).
// 1. Créer une page de paiement (Checkout Session) : POST https://api.stripe.com/v1/checkout/sessions.
// 2. Vérifier la signature du webhook : HMAC-SHA256 de « t.corps » avec le secret du webhook (en-tête Stripe-Signature).

/** Une page de paiement à créer : un seul article, en euros. */
export interface DemandeSession {
  commandeId: number;
  centimes: number;
  libelle: string;
  /** `APP_ORIGIN` : le joueur y revient après avoir payé ou annulé. */
  origine: string;
}

export type CreerSession = (demande: DemandeSession) => Promise<{ id: string; url: string }>;

/** Version de l'API Stripe figée : une mise à jour chez Stripe ne change pas ce que le code envoie et reçoit. */
export const VERSION_API_STRIPE = '2026-11-18.endive';

/** Clé de test (« sk_test_… » ou « rk_test_… ») : aucun vrai argent, la vente est réservée aux admins. */
export const estCleDeTest = (cle: string) => /^[rs]k_test_/.test(cle);

/** Crée les pages de paiement avec la clé Stripe (`STRIPE_SECRET_KEY`, de préférence restreinte « rk_… »). */
export function creerSessionsStripe(cle: string, appel: typeof fetch = fetch): CreerSession {
  return async ({ commandeId, centimes, libelle, origine }) => {
    const corps = new URLSearchParams({
      mode: 'payment',
      locale: 'fr',
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': 'eur',
      'line_items[0][price_data][unit_amount]': String(centimes),
      'line_items[0][price_data][product_data][name]': libelle,
      client_reference_id: String(commandeId),
      'metadata[order_id]': String(commandeId),
      success_url: `${origine}/?paiement=ok`,
      cancel_url: `${origine}/?paiement=annule`,
    });
    const reponse = await appel('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${cle}`,
        'content-type': 'application/x-www-form-urlencoded',
        'idempotency-key': `kadastr-commande-${commandeId}`,
        'stripe-version': VERSION_API_STRIPE,
      },
      body: corps,
    });
    if (!reponse.ok) throw new Error(`Stripe a refusé la page de paiement (${reponse.status})`);
    const session = (await reponse.json()) as { id?: unknown; url?: unknown };
    if (typeof session.id !== 'string' || typeof session.url !== 'string') throw new Error('Réponse Stripe inattendue');
    return { id: session.id, url: session.url };
  };
}

/** Écart toléré entre l'heure de la signature et la nôtre (contre le rejeu d'un vieux message). */
export const TOLERANCE_SIGNATURE_S = 300;

/** Vrai si l'en-tête `Stripe-Signature` (« t=…,v1=… ») signe bien ce corps brut avec ce secret. */
export function signatureStripeValide(
  corps: string,
  entete: string | undefined,
  secret: string,
  maintenant: number,
): boolean {
  if (!entete || !secret) return false;
  const morceaux = entete.split(',').map((m) => m.split('=') as [string, string | undefined]);
  const t = Number(morceaux.find(([cle]) => cle === 't')?.[1]);
  if (!Number.isInteger(t) || Math.abs(maintenant - t) > TOLERANCE_SIGNATURE_S) return false;
  const attendu = createHmac('sha256', secret).update(`${t}.${corps}`).digest();
  return morceaux.some(([cle, valeur]) => {
    if (cle !== 'v1' || !valeur) return false;
    const recu = Buffer.from(valeur, 'hex');
    return recu.length === attendu.length && timingSafeEqual(recu, attendu);
  });
}
