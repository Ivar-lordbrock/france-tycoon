import {
  type CategorieInfra,
  type CodeErreur,
  type ComptesInfra,
  distanceKm,
  type EtatTerritoire,
  equipementsRetenus,
  type FicheCommune,
  lireBlason,
  type ProfilSaison,
  prixAchat,
  prixDeplacementCapitale,
  prixVenteEtat,
  valeurRevente,
  valeurTerritoire,
  type ZoneCode,
} from '@france-tycoon/shared';
import type { Base } from '../../db/connexion.ts';
import {
  COLONNES_REVENU,
  chantierFini,
  type LigneBatimentRevenu,
  revenuDuTerritoire,
  versBatimentRevenu,
} from '../income/revenus.ts';
import { creerLecteurReglages } from '../reglages/calendrier.ts';
import { codesRefus, creerEvaluationOpa } from '../takeovers/conditions.ts';
import { creerLecteurJoueurAchat, raisonsAchat, raisonsVente } from './achat-vente.ts';

interface LigneTerritoire {
  id: number;
  insee: string;
  name: string;
  department: string;
  zone: ZoneCode;
  regionType: 'metropole' | 'outre_mer';
  population: number;
  areaKm2: number | null;
  seasonProfile: ProfilSaison | null;
  communityId: number | null;
  communityName: string | null;
  lat: number;
  lng: number;
  infraScore: number;
  baseValue: number;
  /** Prix d'achat : forcé par un admin, sinon V0. */
  forcedPrice: number | null;
  slots: number;
  ownerId: number | null;
  fortification: number;
  /** Prix payé par le propriétaire (achat ou OPA), `null` si libre. */
  acquiredPrice: number | null;
  shieldUntil: number | null;
  isCapital: number;
  ownerPseudo: string | null;
  ownerColor: string | null;
  ownerAvatar: string | null;
  ownerCoat: string | null;
}

interface LigneBatiment extends LigneBatimentRevenu {
  id: number;
  typeCode: string;
  name: string;
  slotSize: number;
  invested: number;
}

/** Requêtes préparées une fois pour la route GET /territories/:insee. */
export function creerLecteurFiche(db: Base) {
  const territoire = db.prepare<[string], LigneTerritoire>(`
    SELECT t.id, t.insee_code AS insee, t.name, t.department_code AS department, t.zone_code AS zone,
      t.region_type AS regionType, t.population, t.area_km2 AS areaKm2, t.season_profile AS seasonProfile, t.center_lat AS lat, t.center_lng AS lng,
      t.infra_score AS infraScore, t.base_value AS baseValue, t.forced_price AS forcedPrice, t.building_slots AS slots, t.owner_id AS ownerId,
      t.fortification_value AS fortification, t.shield_until AS shieldUntil, t.is_capital AS isCapital, t.acquired_price AS acquiredPrice,
      u.pseudo AS ownerPseudo, u.marker_color AS ownerColor, u.avatar_url AS ownerAvatar, u.coat_of_arms AS ownerCoat,
      c.id AS communityId, c.name AS communityName
    FROM territories AS t LEFT JOIN users AS u ON u.id = t.owner_id
    LEFT JOIN communities AS c ON c.id = t.community_id
    WHERE t.insee_code = ?`);
  const stats = db.prepare<[number], { category: CategorieInfra; source: 'bpe' | 'osm'; count: number }>(
    'SELECT category, source, count FROM territory_stats WHERE territory_id = ?',
  );
  const batiments = db.prepare<[number], LigneBatiment>(`
    SELECT b.id, bt.code AS typeCode, bt.name, b.level, b.target_level AS targetLevel,
      b.works_ends_at AS worksEndsAt, bt.slot_size AS slotSize, b.invested_cash AS invested, ${COLONNES_REVENU}
    FROM buildings AS b JOIN building_types AS bt ON bt.id = b.building_type_id
    WHERE b.territory_id = ?
    ORDER BY b.id`);
  const opaEnCours = db.prepare<[number], { id: number; endsAt: number }>(
    "SELECT id, expires_at AS endsAt FROM takeovers WHERE territory_id = ? AND status = 'pending'",
  );
  const fete = db.prepare<[number, number, number], { until: number; pct: number }>(`
    SELECT ends_at AS until, income_pct AS pct FROM territory_festivals
    WHERE territory_id = ? AND user_id = ? AND ends_at > ? ORDER BY ends_at DESC LIMIT 1`);
  // Son jumelage proposé ou en cours (5.15), avec l'autre commune et son propriétaire.
  const jumelage = db.prepare<
    { id: number },
    {
      id: number;
      status: 'proposed' | 'active';
      pct: number;
      incoming: number;
      insee: string;
      name: string;
      pseudo: string | null;
      lat: number;
      lng: number;
    }
  >(`
    SELECT j.id, j.status, j.income_pct AS pct, j.territory_b = @id AS incoming, o.insee_code AS insee, o.name, u.pseudo,
      o.center_lat AS lat, o.center_lng AS lng
    FROM territory_twinnings AS j
    JOIN territories AS o ON o.id = CASE WHEN j.territory_a = @id THEN j.territory_b ELSE j.territory_a END
    LEFT JOIN users AS u ON u.id = o.owner_id
    WHERE j.status IN ('proposed', 'active') AND @id IN (j.territory_a, j.territory_b)
    ORDER BY j.id DESC LIMIT 1`);
  const joueur = creerLecteurJoueurAchat(db);
  // Faire de ma commune ma capitale : il faut déjà une capitale (le siège social) ; le prix dépend des déplacements passés.
  const capitaleDe = db.prepare<[number], { movedAt: number | null; aCapitale: number }>(`
    SELECT capital_moved_at AS movedAt,
      EXISTS (SELECT 1 FROM territories WHERE owner_id = u.id AND is_capital = 1) AS aCapitale
    FROM users AS u WHERE u.id = ?`);
  const evaluerOpa = creerEvaluationOpa(db);
  const reglages = creerLecteurReglages(db);

  /** La fiche d'une commune vue par `moi` (ou par un visiteur), `null` si le code INSEE est inconnu. */
  return function lireFiche(insee: string, moi: number | null, maintenant: number): FicheCommune | null {
    const t = territoire.get(insee);
    if (!t) return null;

    const comptes: ComptesInfra = {};
    for (const { category, source, count } of stats.all(t.id)) {
      comptes[category] = { ...comptes[category], [source]: count };
    }
    const liste = batiments.all(t.id).map(versBatimentRevenu);
    const investi = liste.reduce((total, b) => total + b.invested, 0);
    const opa = opaEnCours.get(t.id) ?? null;
    const bouclier = t.shieldUntil !== null && t.shieldUntil > maintenant ? t.shieldUntil : null;
    const j = jumelage.get({ id: t.id });

    let state: EtatTerritoire;
    if (t.ownerId === null) state = 'free';
    else if (opa) state = 'takeover';
    else if (t.ownerId === moi) state = 'mine';
    else if (bouclier) state = 'shield';
    else state = 'rival';

    // Achat d'une commune libre (V0 × réglage, ou prix forcé par un admin) et vente à l'État : mêmes règles que les routes.
    const prix = prixAchat(t.baseValue, reglages(maintenant).price, t.forcedPrice);
    const buyReasons: CodeErreur[] = raisonsAchat(
      t.ownerId,
      moi,
      moi !== null && t.ownerId === null ? joueur.get(moi) : undefined,
      prix,
    );
    const sellReasons = raisonsVente(t.ownerId, moi, t.isCapital === 1, opa !== null);
    const totalValue = valeurTerritoire(t.baseValue, investi, t.fortification);
    // OPA : mêmes règles que le devis et le lancement (`takeovers/conditions.ts`).
    const takeoverReasons: CodeErreur[] =
      moi === null ? ['UNAUTHENTICATED'] : codesRefus(evaluerOpa(moi, { ...t, investi }, maintenant).refus);
    const cap = moi !== null && t.ownerId === moi && t.isCapital !== 1 ? capitaleDe.get(moi) : undefined;
    const capitalMoveCost = cap?.aCapitale ? prixDeplacementCapitale(cap.movedAt !== null) : null;

    return {
      insee: t.insee,
      name: t.name,
      department: t.department,
      zone: t.zone,
      regionType: t.regionType,
      population: t.population,
      areaKm2: t.areaKm2,
      seasonProfile: t.seasonProfile,
      community: t.communityId !== null ? { id: t.communityId, name: t.communityName ?? '' } : null,
      center: { lat: t.lat, lng: t.lng },
      infraScore: t.infraScore,
      equipments: equipementsRetenus(comptes),
      baseValue: t.baseValue,
      totalValue,
      incomePerHour: revenuDuTerritoire(t.baseValue, liste, maintenant),
      buildingSlots: { total: t.slots, used: liste.reduce((total, b) => total + b.slotSize, 0) },
      state,
      owner:
        t.ownerId === null
          ? null
          : {
              pseudo: t.ownerPseudo ?? '',
              markerColor: t.ownerColor ?? '#2563eb',
              avatarUrl: t.ownerAvatar,
              isMe: t.ownerId === moi,
              coatOfArms: lireBlason(t.ownerCoat),
            },
      isCapital: t.isCapital === 1,
      shieldUntil: bouclier,
      takeover: opa,
      festival: t.ownerId !== null && t.ownerId === moi ? (fete.get(t.id, moi, maintenant) ?? null) : null,
      // Une proposition ne se voit que de son propriétaire ; un jumelage en cours se voit de tous.
      twinning:
        j && (j.status === 'active' || (t.ownerId !== null && t.ownerId === moi))
          ? {
              id: j.id,
              status: j.status,
              partner: { insee: j.insee, name: j.name, pseudo: j.pseudo },
              incoming: j.incoming === 1,
              pct: j.pct,
              distanceKm: Math.round(distanceKm(t, j)),
            }
          : null,
      // Un chantier fini s'affiche terminé, même si son propriétaire n'est pas encore revenu le valider.
      buildings: liste.map((b) =>
        chantierFini(b, maintenant)
          ? {
              id: b.id,
              typeCode: b.typeCode,
              name: b.name,
              level: b.targetLevel ?? b.level,
              targetLevel: null,
              worksEndsAt: null,
            }
          : {
              id: b.id,
              typeCode: b.typeCode,
              name: b.name,
              level: b.level,
              targetLevel: b.targetLevel,
              worksEndsAt: b.worksEndsAt,
            },
      ),
      actions: {
        canBuy: buyReasons.length === 0,
        buyPrice: t.ownerId === null ? prix : null,
        buyReasons,
        canSell: sellReasons.length === 0,
        sellPrice:
          moi !== null && t.ownerId === moi
            ? prixVenteEtat(valeurRevente(t.baseValue, t.acquiredPrice, investi, t.fortification))
            : null,
        sellReasons,
        canTakeover: takeoverReasons.length === 0,
        takeoverReasons,
        capitalMoveCost,
      },
    };
  };
}
