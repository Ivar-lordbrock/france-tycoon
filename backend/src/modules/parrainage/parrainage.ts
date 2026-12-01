import {
  PARRAINAGE_COMMUNES,
  PARRAINAGE_DELAI_S,
  PARRAINAGE_GEMMES,
  PARRAINAGE_MAX_FILLEULS,
  type ParrainageReponse,
} from '@france-tycoon/shared';
import type { Base } from '../../db/connexion.ts';
import { ErreurMetier } from '../../erreurs.ts';
import { wallet } from '../wallet/wallet.ts';

interface Joueur {
  id: number;
  pseudo: string;
  referredBy: number | null;
  rewardedAt: number | null;
  createdAt: number;
}

const refus = (message: string) => new ErreurMetier('REFERRAL_INVALID', 409, message);

/** Parrainage (docs/05 § 5.16) : choisir son parrain, puis 50 gemmes chacun quand le filleul a 3 communes. */
export function creerParrainage(db: Base) {
  const colonnes = `id, pseudo, referred_by AS referredBy, referral_rewarded_at AS rewardedAt, created_at AS createdAt`;
  const parId = db.prepare<[number], Joueur>(`SELECT ${colonnes} FROM users WHERE id = ?`);
  const parPseudo = db.prepare<[string], Joueur>(
    `SELECT ${colonnes} FROM users WHERE pseudo = ? AND status = 'active'`,
  );
  const filleuls = db.prepare<[number], { tous: number; payes: number }>(`
    SELECT count(*) AS tous, count(referral_rewarded_at) AS payes FROM users WHERE referred_by = ?`);
  const communes = db.prepare<[number], number>('SELECT count(*) FROM territories WHERE owner_id = ?').pluck();
  const lier = db.prepare<[number, number]>(
    'UPDATE users SET referred_by = ?, updated_at = unixepoch() WHERE id = ? AND referred_by IS NULL',
  );
  const marquer = db.prepare<[number, number]>(
    'UPDATE users SET referral_rewarded_at = ? WHERE id = ? AND referral_rewarded_at IS NULL',
  );
  const notifier = db.prepare<[number, string, number]>(
    "INSERT INTO notifications (user_id, kind, payload, created_at) VALUES (?, 'gift_received', ?, ?)",
  );

  function lire(id: number): Joueur {
    const j = parId.get(id);
    if (!j) throw new Error(`Joueur inconnu : ${id}`);
    return j;
  }

  /** Verse les gemmes du filleul et de son parrain, une seule fois, dès que le filleul a 3 communes. */
  function recompenser(filleulId: number, maintenant: number): void {
    const f = lire(filleulId);
    if (f.referredBy === null || f.rewardedAt !== null || (communes.get(filleulId) ?? 0) < PARRAINAGE_COMMUNES) return;
    if (marquer.run(maintenant, filleulId).changes !== 1) return;
    const parrain = lire(f.referredBy);
    const ref = { type: 'referral', id: filleulId };
    const verser = (userId: number, role: 'referee' | 'referrer', message: string) => {
      wallet.apply(db, {
        userId,
        currency: 'gems',
        amount: PARRAINAGE_GEMMES,
        reason: 'quest_reward',
        ref,
        idempotencyKey: `parrainage:${role}:${filleulId}`,
        metadata: { referral: role },
      });
      const contenu = { currency: 'gems', amount: PARRAINAGE_GEMMES, message };
      notifier.run(userId, JSON.stringify(contenu), maintenant);
    };
    verser(filleulId, 'referee', `Parrainage : merci d’être venu avec ${parrain.pseudo} !`);
    verser(
      parrain.id,
      'referrer',
      `Parrainage : ${f.pseudo} a ${PARRAINAGE_COMMUNES} communes, merci de l’avoir invité !`,
    );
  }

  function etat(moi: number): ParrainageReponse {
    const j = lire(moi);
    const { tous, payes } = filleuls.get(moi) ?? { tous: 0, payes: 0 };
    return {
      referrer: j.referredBy === null ? null : lire(j.referredBy).pseudo,
      chooseUntil: j.createdAt + PARRAINAGE_DELAI_S,
      rewarded: j.rewardedAt !== null,
      referees: tous,
      rewardedReferees: payes,
    };
  }

  /** POST /me/referral : une seule fois, dans les 7 jours après l'inscription. */
  function choisir(moi: number, pseudo: string, maintenant: number): ParrainageReponse {
    db.transaction(() => {
      const j = lire(moi);
      if (j.referredBy !== null) throw refus('Tu as déjà un parrain.');
      if (maintenant > j.createdAt + PARRAINAGE_DELAI_S) {
        throw refus('Trop tard : on choisit son parrain dans les 7 jours après l’inscription.');
      }
      const parrain = parPseudo.get(pseudo.trim());
      if (!parrain) throw new ErreurMetier('NOT_FOUND', 404, `Aucun joueur ne s’appelle « ${pseudo.trim()} ».`);
      if (parrain.id === moi) throw refus('Tu ne peux pas être ton propre parrain.');
      if (parrain.referredBy === moi) throw refus('Ce joueur est ton filleul : il ne peut pas être ton parrain.');
      if ((filleuls.get(parrain.id)?.tous ?? 0) >= PARRAINAGE_MAX_FILLEULS) {
        throw refus(`${parrain.pseudo} a déjà ${PARRAINAGE_MAX_FILLEULS} filleuls.`);
      }
      lier.run(parrain.id, moi);
      recompenser(moi, maintenant); // il a peut-être déjà ses 3 communes
    }).immediate();
    return etat(moi);
  }

  return { etat, choisir, recompenser };
}
