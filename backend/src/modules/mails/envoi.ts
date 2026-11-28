import { createHmac, timingSafeEqual } from 'node:crypto';

/** Un mail prêt à partir. */
export interface Mail {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Lien « ne plus recevoir ces mails » (en-tête List-Unsubscribe, désinscription en un clic). */
  stopUrl: string;
}

/** Envoie un mail ; rejette en cas d'échec. */
export type Envoyeur = (mail: Mail) => Promise<void>;

/** Envoi par l'API de Brevo (gratuit jusqu'à 300 mails par jour). `expediteur` : « Nom <adresse> » ou « adresse ». */
export function creerEnvoyeurBrevo(cle: string, expediteur: string): Envoyeur {
  const trouve = /^(.*)<(.+)>$/.exec(expediteur.trim());
  const sender = trouve
    ? { name: trouve[1]?.trim() || 'Kadastr', email: trouve[2]?.trim() }
    : { email: expediteur.trim() };
  return async (mail) => {
    const reponse = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': cle, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender,
        to: [{ email: mail.to }],
        subject: mail.subject,
        htmlContent: mail.html,
        textContent: mail.text,
        headers: { 'List-Unsubscribe': `<${mail.stopUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!reponse.ok) throw new Error(`Brevo a répondu ${reponse.status} : ${(await reponse.text()).slice(0, 200)}`);
  };
}

/** Jeton du lien de désinscription : signé avec le secret du serveur, il ne vaut que pour ce joueur. */
export function jetonDesinscription(secret: string, userId: number): string {
  return createHmac('sha256', secret).update(`mail-stop:${userId}`).digest('base64url').slice(0, 32);
}

export function jetonValide(secret: string, userId: number, jeton: string): boolean {
  const attendu = Buffer.from(jetonDesinscription(secret, userId));
  const recu = Buffer.from(jeton);
  return attendu.length === recu.length && timingSafeEqual(attendu, recu);
}
