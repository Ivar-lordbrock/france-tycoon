import { type CommandeGemmesReponse, type IdPackGemmes, PACKS_GEMMES } from '@france-tycoon/shared';
import type { Base } from '../../db/connexion.ts';
import { ErreurMetier } from '../../erreurs.ts';
import { wallet } from '../wallet/wallet.ts';
import { type CreerSession, signatureStripeValide } from './stripe.ts';

/** Branché par `server.ts` seulement si les deux clés Stripe sont posées : sinon la vente en euros est fermée. */
export interface OptionsPaiements {
  creerSession: CreerSession;
  /** `STRIPE_WEBHOOK_SECRET` (« whsec_… ») : signe les messages du webhook. */
  secretWebhook: string;
  /** `APP_ORIGIN` sans « / » final. */
  origine: string;
  /** Clé de test : la vente n'est ouverte qu'aux admins (sinon tout joueur aurait des gemmes avec la fausse carte). */
  essai?: boolean;
}

interface Commande {
  id: number;
  userId: number;
  centimes: number;
  gemmes: number;
  status: string;
}

/** Un message du webhook Stripe : seuls ces champs servent. */
interface EvenementStripe {
  type?: string;
  data?: { object?: { id?: string; payment_status?: string; amount_total?: number } };
}

const PAYE = new Set(['checkout.session.completed', 'checkout.session.async_payment_succeeded']);
const RATE = new Set(['checkout.session.expired', 'checkout.session.async_payment_failed']);

const fermee = () => new ErreurMetier('FEATURE_DISABLED', 503, 'L’achat de gemmes en euros n’est pas encore ouvert.');

/** Achat de gemmes en euros (docs/04 § Paiements) : une commande `payment_orders`, payée sur la page Stripe. */
export function creerPaiements(db: Base, options: OptionsPaiements | undefined, adminEmails: readonly string[] = []) {
  const admins = JSON.stringify(adminEmails.map((e) => e.toLowerCase()));
  const estAdmin = db
    .prepare<[number, string], number>(`
      SELECT 1 FROM users AS u WHERE u.id = ?
        AND (lower(u.email) IN (SELECT value FROM json_each(?))
          OR EXISTS (SELECT 1 FROM staff_roles WHERE user_id = u.id AND role = 'admin'))`)
    .pluck();
  const inserer = db
    .prepare<[number, number, number], number>(`
      INSERT INTO payment_orders (user_id, provider, amount_eur_cents, gems_granted)
      VALUES (?, 'stripe', ?, ?) RETURNING id`)
    .pluck();
  const noterSession = db.prepare<[string, number]>(
    'UPDATE payment_orders SET provider_ref = ?, updated_at = unixepoch() WHERE id = ?',
  );
  const changerStatut = db.prepare<[string, number, number]>(
    "UPDATE payment_orders SET status = ?, updated_at = ? WHERE id = ? AND status = 'created'",
  );
  const parSession = db.prepare<[string], Commande>(`
    SELECT id, user_id AS userId, amount_eur_cents AS centimes, gems_granted AS gemmes, status
    FROM payment_orders WHERE provider_ref = ?`);

  /** La vente est-elle ouverte pour ce joueur (`undefined` : pas connecté) ? */
  function ouvertPour(moi: number | undefined): boolean {
    if (!options) return false;
    if (!options.essai) return true;
    return moi !== undefined && estAdmin.get(moi, admins) !== undefined;
  }

  /** POST /payments/checkout : crée la commande, puis la page de paiement Stripe où envoyer le joueur. */
  async function commander(
    moi: number,
    pack: IdPackGemmes,
    maintenant: number,
    surErreur: (err: unknown) => void,
  ): Promise<CommandeGemmesReponse> {
    if (!options || !ouvertPour(moi)) throw fermee();
    const { centimes, gemmes } = PACKS_GEMMES[pack];
    const id = db.transaction(() => inserer.get(moi, centimes, gemmes) as number).immediate();
    try {
      const session = await options.creerSession({
        commandeId: id,
        centimes,
        libelle: `${gemmes} gemmes Kadastr`,
        origine: options.origine,
      });
      db.transaction(() => noterSession.run(session.id, id)).immediate();
      return { url: session.url };
    } catch (err) {
      surErreur(err);
      db.transaction(() => changerStatut.run('failed', maintenant, id)).immediate();
      throw new ErreurMetier('INTERNAL_ERROR', 502, 'Le paiement ne répond pas : réessaie dans un moment.');
    }
  }

  /** Webhook Stripe : signature vérifiée, puis les gemmes créditées une seule fois par commande. */
  function recevoir(corps: string, signature: string | undefined, maintenant: number): void {
    if (!options) throw fermee();
    if (!signatureStripeValide(corps, signature, options.secretWebhook, maintenant)) {
      throw new ErreurMetier('VALIDATION_ERROR', 400, 'Signature Stripe invalide.');
    }
    const evenement = JSON.parse(corps) as EvenementStripe;
    const session = evenement.data?.object;
    const type = evenement.type ?? '';
    if (!session?.id || !(PAYE.has(type) || RATE.has(type))) return;
    const sessionId = session.id;
    db.transaction(() => {
      const c = parSession.get(sessionId);
      if (c?.status !== 'created') return; // inconnue, ou déjà traitée
      if (RATE.has(type)) {
        changerStatut.run('failed', maintenant, c.id);
        return;
      }
      // Paiement différé (virement…) : on attend « async_payment_succeeded ». Montant inattendu : on ne touche à rien.
      if (session.payment_status !== 'paid' || session.amount_total !== c.centimes) return;
      changerStatut.run('paid', maintenant, c.id);
      wallet.apply(db, {
        userId: c.userId,
        currency: 'gems',
        amount: c.gemmes,
        reason: 'gems_purchase',
        ref: { type: 'payment_order', id: c.id },
        idempotencyKey: `stripe:${sessionId}`,
        metadata: { centimes: c.centimes },
      });
    }).immediate();
  }

  return { ouvertPour, commander, recevoir };
}
