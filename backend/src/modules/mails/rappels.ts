import {
  type ContenuAvertissementInactivite,
  type ContenuOpaRecue,
  LIBERATION_INACTIVITE_S,
} from '@france-tycoon/shared';
import type { Base } from '../../db/connexion.ts';
import { type Envoyeur, jetonDesinscription, type Mail } from './envoi.ts';

// Mails de rappel (tâche `send-mails`, toutes les 5 min) :
// - J+7 sans venir, avec au moins une commune : « les habitants ont besoin de toi » ;
// - J+11 : la notification `inactivity_warning` part aussi par mail (rachat par l'État à J+14) ;
// - OPA reçue (`takeover_received`) alors que le joueur n'est pas venu depuis 1 h.
// `email_log` garde un mail au plus par joueur, type et ref : jamais deux fois le même.

const JOUR_S = 86_400;
/** Les notifications plus vieilles ne partent pas par mail (évite une rafale à la mise en ligne). */
const FENETRE_NOTIFICATIONS_S = JOUR_S;
/** Un joueur venu dans l'heure a vu l'OPA dans le jeu : pas de mail. */
const ABSENT_DEPUIS_S = 3_600;

export type TypeMail = 'inactive_7d' | 'inactivity_warning' | 'takeover_received';

export interface OptionsRappels {
  envoyer: Envoyeur;
  /** `APP_ORIGIN`, sans « / » final : liens du jeu et de désinscription. */
  origine: string;
  /** Signe les liens de désinscription. */
  secret: string;
  /** Échec d'envoi (journal du serveur). */
  surErreur?: (erreur: unknown) => void;
}

interface Destinataire {
  userId: number;
  email: string;
  pseudo: string;
}

interface DonneesMail {
  pseudo: string;
  commune: string;
  communes: number;
  /** Rachat par l'État (inactivité) ou fin de l'OPA, en secondes. */
  date: number;
  attaquant?: string;
  offre?: number;
  defense?: number;
}

const ECHAPPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const echapper = (texte: string) => texte.replace(/[&<>"']/g, (c) => ECHAPPES[c] ?? c);
const montant = (n: number) => `${new Intl.NumberFormat('fr-FR').format(n)} ₮`;
const PARIS = { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long' } as const;
const jour = (s: number) => new Intl.DateTimeFormat('fr-FR', PARIS).format(s * 1000);
const jourEtHeure = (s: number) =>
  new Intl.DateTimeFormat('fr-FR', { ...PARIS, hour: '2-digit', minute: '2-digit' }).format(s * 1000);

/** Le texte de chaque mail : sujet, paragraphes (texte brut, échappé pour le HTML ensuite) et bouton. */
export function texteMail(type: TypeMail, d: DonneesMail): { sujet: string; paragraphes: string[]; bouton: string } {
  const lesCommunes = d.communes > 1 ? `tes ${d.communes} communes` : 'ta commune';
  if (type === 'inactive_7d') {
    return {
      sujet: `Les habitants de ${d.commune} ont besoin de toi`,
      paragraphes: [
        `Bonjour ${d.pseudo},`,
        `Ça fait une semaine qu’on ne t’a pas vu sur Kadastr. Les habitants de ${d.commune} comptent sur leur maire : tes chantiers et tes revenus t’attendent.`,
        `Sans visite d’ici le ${jour(d.date)}, l’État rachètera ${lesCommunes} à moitié prix.`,
      ],
      bouton: 'Revenir sur Kadastr',
    };
  }
  if (type === 'inactivity_warning') {
    return {
      sujet: `Plus que 3 jours pour garder ${lesCommunes}`,
      paragraphes: [
        `Bonjour ${d.pseudo},`,
        `Sans visite avant le ${jourEtHeure(d.date)}, l’État rachètera ${lesCommunes} à moitié prix. Elles seront libres : n’importe quel joueur pourra les prendre.`,
        'Une simple connexion suffit pour tout garder.',
      ],
      bouton: 'Garder mes communes',
    };
  }
  return {
    sujet: `OPA sur ${d.commune} !`,
    paragraphes: [
      `Bonjour ${d.pseudo},`,
      `${d.attaquant ?? 'Un joueur'} lance une OPA de ${montant(d.offre ?? 0)} sur ta commune ${d.commune}.`,
      `Tu as jusqu’au ${jourEtHeure(d.date)} pour te défendre (coût : ${montant(d.defense ?? 0)}). Sinon, ${d.commune} change de main.`,
    ],
    bouton: 'Défendre ma commune',
  };
}

function composer(dest: Destinataire, texte: ReturnType<typeof texteMail>, origine: string, secret: string): Mail {
  const jeu = `${origine}/`;
  const stopUrl = `${origine}/api/v1/mails/stop?u=${dest.userId}&t=${jetonDesinscription(secret, dest.userId)}`;
  const corps = texte.paragraphes.map((p) => `<p style="margin:0 0 14px">${echapper(p)}</p>`).join('');
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#16181c;padding:24px;font-family:Arial,sans-serif;color:#e8e6e1">
<div style="max-width:520px;margin:0 auto;background:#202328;border-radius:16px;padding:28px">
<p style="margin:0 0 18px;font-size:22px;font-weight:bold;color:#f5c542">Kadastr</p>${corps}
<p style="margin:22px 0"><a href="${jeu}" style="background:#f5c542;color:#16181c;padding:12px 20px;border-radius:999px;font-weight:bold;text-decoration:none">${echapper(texte.bouton)}</a></p>
<p style="margin:24px 0 0;font-size:12px;color:#9a9ca1">Tu reçois ce mail parce que tu joues à Kadastr. <a href="${stopUrl}" style="color:#9a9ca1">Ne plus recevoir ces mails</a>.</p>
</div></body></html>`;
  const text = `${texte.paragraphes.join('\n\n')}\n\n${texte.bouton} : ${jeu}\n\nNe plus recevoir ces mails : ${stopUrl}\n`;
  return { to: dest.email, subject: texte.sujet, html, text, stopUrl };
}

type Absent = Destinataire & { lastActiveAt: number; commune: string; communes: number };
type NotificationAEnvoyer = Destinataire & {
  id: number;
  kind: 'inactivity_warning' | 'takeover_received';
  payload: string;
  communes: number;
};

export function creerRappelsMail(db: Base, { envoyer, origine, secret, surErreur }: OptionsRappels) {
  const absents7j = db.prepare<{ j7: number; j11: number }, Absent>(`
    SELECT u.id AS userId, u.email, u.pseudo, u.last_active_at AS lastActiveAt,
      (SELECT name FROM territories WHERE owner_id = u.id ORDER BY is_capital DESC, population DESC, id LIMIT 1) AS commune,
      (SELECT count(*) FROM territories WHERE owner_id = u.id) AS communes
    FROM users AS u
    WHERE u.status = 'active' AND u.email_opt_out = 0
      AND u.last_active_at <= @j7 AND u.last_active_at > @j11
      AND EXISTS (SELECT 1 FROM territories WHERE owner_id = u.id)
      AND NOT EXISTS (SELECT 1 FROM email_log WHERE user_id = u.id AND kind = 'inactive_7d' AND ref = u.last_active_at)
    ORDER BY u.id`);
  const notifications = db.prepare<{ depuis: number; absent: number }, NotificationAEnvoyer>(`
    SELECT n.id, n.kind, n.payload, u.id AS userId, u.email, u.pseudo,
      (SELECT count(*) FROM territories WHERE owner_id = u.id) AS communes
    FROM notifications AS n JOIN users AS u ON u.id = n.user_id
    WHERE n.kind IN ('inactivity_warning', 'takeover_received') AND n.created_at >= @depuis
      AND u.status = 'active' AND u.email_opt_out = 0
      AND (n.kind <> 'takeover_received' OR u.last_active_at < n.created_at - @absent)
      AND NOT EXISTS (SELECT 1 FROM email_log WHERE user_id = u.id AND kind = n.kind AND ref = n.id)
    ORDER BY n.id`);
  const noter = db
    .prepare<[number, TypeMail, number, number], number>(
      'INSERT INTO email_log (user_id, kind, ref, created_at) VALUES (?, ?, ?, ?) RETURNING id',
    )
    .pluck();
  const marquer = db.prepare<[string, number]>('UPDATE email_log SET status = ? WHERE id = ?');

  /** Choisit les mails à envoyer et les note dans `email_log` (une transaction). */
  function preparer(maintenant: number): { logId: number; mail: Mail }[] {
    return db
      .transaction(() => {
        const sortie: { logId: number; mail: Mail }[] = [];
        const ajouter = (dest: Destinataire, type: TypeMail, ref: number, texte: ReturnType<typeof texteMail>) => {
          const logId = noter.get(dest.userId, type, ref, maintenant) as number;
          sortie.push({ logId, mail: composer(dest, texte, origine, secret) });
        };
        for (const u of absents7j.all({ j7: maintenant - 7 * JOUR_S, j11: maintenant - 11 * JOUR_S })) {
          const date = u.lastActiveAt + LIBERATION_INACTIVITE_S;
          ajouter(u, 'inactive_7d', u.lastActiveAt, texteMail('inactive_7d', { ...u, date }));
        }
        for (const n of notifications.all({ depuis: maintenant - FENETRE_NOTIFICATIONS_S, absent: ABSENT_DEPUIS_S })) {
          if (n.kind === 'inactivity_warning') {
            const p = JSON.parse(n.payload) as ContenuAvertissementInactivite;
            ajouter(n, n.kind, n.id, texteMail(n.kind, { ...n, commune: '', date: p.releaseAt }));
          } else {
            const p = JSON.parse(n.payload) as ContenuOpaRecue;
            const texte = texteMail(n.kind, {
              ...n,
              commune: p.territoryName,
              date: p.expiresAt,
              attaquant: p.attackerPseudo,
              offre: p.offerAmount,
              defense: p.defenseCost,
            });
            ajouter(n, n.kind, n.id, texte);
          }
        }
        return sortie;
      })
      .immediate();
  }

  /** Tâche `send-mails` : prépare, puis envoie (le statut passe à `sent` ou `error` à la réponse). */
  function lancer(maintenant: number): { prepares: number; envois: Promise<void> } {
    const liste = preparer(maintenant);
    const envois = Promise.all(
      liste.map(({ logId, mail }) =>
        envoyer(mail).then(
          () => {
            marquer.run('sent', logId);
          },
          (erreur: unknown) => {
            marquer.run('error', logId);
            surErreur?.(erreur);
          },
        ),
      ),
    ).then(() => undefined);
    return { prepares: liste.length, envois };
  }

  return { preparer, lancer };
}
