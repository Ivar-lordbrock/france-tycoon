import {
  type ContenuJumelage,
  distanceKm,
  JUMELAGES_PAR_COMMUNE,
  type JumelageReponse,
  pctJumelage,
} from '@france-tycoon/shared';
import type { Base } from '../../db/connexion.ts';
import { ErreurMetier } from '../../erreurs.ts';

interface Commune {
  id: number;
  insee: string;
  name: string;
  ownerId: number | null;
  lat: number;
  lng: number;
}

interface Jumelage {
  id: number;
  status: 'proposed' | 'active' | 'ended';
  a: number;
  b: number;
  pct: number;
}

/**
 * Jumelages entre communes (docs/05, 5.15) : je propose de jumeler une de mes communes (A) avec celle d'un autre
 * joueur (B) ; il accepte ou refuse. Actif, chacune gagne un bonus de revenu selon la distance (`pctJumelage`,
 * figé à la proposition ; calcul dans `income/revenus.ts`).
 * Il tient à la commune : quand elle change de propriétaire, le déclencheur de la migration 029 annule les
 * propositions et prévient le nouveau propriétaire.
 */
export function creerJumelages(db: Base) {
  const commune = db.prepare<[string], Commune>(
    'SELECT id, insee_code AS insee, name, owner_id AS ownerId, center_lat AS lat, center_lng AS lng FROM territories WHERE insee_code = ?',
  );
  const communeParId = db.prepare<[number], Commune>(
    'SELECT id, insee_code AS insee, name, owner_id AS ownerId, center_lat AS lat, center_lng AS lng FROM territories WHERE id = ?',
  );
  const enCours = db
    .prepare<[number], number>(
      "SELECT count(*) FROM territory_twinnings WHERE status IN ('proposed', 'active') AND ? IN (territory_a, territory_b)",
    )
    .pluck();
  const inserer = db
    .prepare<[number, number, number, number, number], number>(
      'INSERT INTO territory_twinnings (territory_a, territory_b, proposed_by, income_pct, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id',
    )
    .pluck();
  const lire = db.prepare<[number], Jumelage>(
    'SELECT id, status, territory_a AS a, territory_b AS b, income_pct AS pct FROM territory_twinnings WHERE id = ?',
  );
  const activer = db.prepare<[number, number]>(
    "UPDATE territory_twinnings SET status = 'active', accepted_at = ? WHERE id = ? AND status = 'proposed'",
  );
  const finir = db.prepare<[number, number]>(
    "UPDATE territory_twinnings SET status = 'ended', ended_at = ? WHERE id = ? AND status <> 'ended'",
  );
  const pseudo = db.prepare<[number], string>('SELECT pseudo FROM users WHERE id = ?').pluck();
  const notifier = db.prepare<[number, string, number]>(
    "INSERT INTO notifications (user_id, kind, payload, created_at) VALUES (?, 'twinning', ?, ?)",
  );

  const refus = (message: string) => new ErreurMetier('TWINNING_INVALID', 409, message);
  const introuvable = () => new ErreurMetier('NOT_FOUND', 404, 'Aucun jumelage avec ce numéro.');

  /** Un message au propriétaire de `sienne` (s'il y en a un et que ce n'est pas moi), de son point de vue. */
  function prevenir(
    event: ContenuJumelage['event'],
    sienne: Commune,
    autre: Commune,
    moi: number,
    maintenant: number,
    pct?: number,
  ) {
    if (sienne.ownerId === null || sienne.ownerId === moi) return;
    const contenu: ContenuJumelage = {
      event,
      insee: sienne.insee,
      name: sienne.name,
      otherInsee: autre.insee,
      otherName: autre.name,
      pseudo: pseudo.get(moi) ?? null,
      ...(pct ? { pct } : {}),
    };
    notifier.run(sienne.ownerId, JSON.stringify(contenu), maintenant);
  }

  /** Le jumelage et ses deux communes ; 404 si aucune des deux n'est à moi. */
  function lireMien(moi: number, id: number) {
    const j = lire.get(id);
    if (!j || j.status === 'ended') throw introuvable();
    const a = communeParId.get(j.a);
    const b = communeParId.get(j.b);
    if (!a || !b || (a.ownerId !== moi && b.ownerId !== moi)) throw introuvable();
    return { j, a, b };
  }

  return {
    /** POST /twinnings : je propose de jumeler ma commune `from` avec la commune `to` d'un autre joueur. */
    proposer(moi: number, from: string, to: string, maintenant: number): JumelageReponse {
      return db
        .transaction((): JumelageReponse => {
          const a = commune.get(from);
          const b = commune.get(to);
          if (!a || !b) throw new ErreurMetier('TERRITORY_NOT_FOUND', 404, 'Une de ces communes n’existe pas.');
          if (a.ownerId !== moi) throw new ErreurMetier('FORBIDDEN', 403, `${a.name} n’est pas à toi.`);
          if (b.ownerId === null || b.ownerId === moi) {
            throw refus('On ne jumelle qu’avec la commune d’un autre joueur.');
          }
          for (const c of [a, b]) {
            if ((enCours.get(c.id) ?? 0) >= JUMELAGES_PAR_COMMUNE) throw refus(`${c.name} a déjà un jumelage.`);
          }
          const pct = pctJumelage(distanceKm(a, b));
          const id = inserer.get(a.id, b.id, moi, pct, maintenant) as number;
          prevenir('proposed', b, a, moi, maintenant, pct);
          return { id, status: 'proposed', pct };
        })
        .immediate();
    },

    /** POST /twinnings/:id/accept : j'accepte une proposition reçue sur une de mes communes. */
    accepter(moi: number, id: number, maintenant: number): JumelageReponse {
      return db
        .transaction((): JumelageReponse => {
          const { j, a, b } = lireMien(moi, id);
          if (j.status !== 'proposed' || b.ownerId !== moi) throw refus('Rien à accepter ici.');
          activer.run(maintenant, id);
          prevenir('accepted', a, b, moi, maintenant, j.pct);
          return { id, status: 'active', pct: j.pct };
        })
        .immediate();
    },

    /** DELETE /twinnings/:id : je refuse (reçue), j'annule (envoyée) ou je romps (en cours). */
    terminer(moi: number, id: number, maintenant: number): void {
      db.transaction(() => {
        const { j, a, b } = lireMien(moi, id);
        finir.run(maintenant, id);
        const event = j.status === 'active' ? 'ended' : b.ownerId === moi ? 'refused' : 'cancelled';
        if (a.ownerId === moi) prevenir(event, b, a, moi, maintenant);
        else prevenir(event, a, b, moi, maintenant);
      }).immediate();
    },
  };
}
