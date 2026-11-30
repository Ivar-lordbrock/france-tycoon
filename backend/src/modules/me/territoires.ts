import {
  type MesTerritoires,
  type MonTerritoire,
  placesOccupees,
  valeurTerritoire,
  type ZoneCode,
} from '@france-tycoon/shared';
import type { Base } from '../../db/connexion.ts';
import { creerLecteurChantiers } from '../buildings/file.ts';
import { creerLecteurRevenus, revenuDuTerritoire } from '../income/revenus.ts';

interface LigneTerritoire {
  id: number;
  insee: string;
  name: string;
  zone: ZoneCode;
  baseValue: number;
  fortification: number;
  isCapital: number;
  shieldUntil: number | null;
  slots: number;
  invested: number;
  used: number;
  communityId: number | null;
  communityName: string | null;
  lat: number;
  lng: number;
}

/** GET /me/territories : mes communes (capitale d'abord, puis dans l'ordre d'achat) et leurs chantiers. */
export function creerLecteurMesTerritoires(db: Base) {
  const territoires = db.prepare<[number], LigneTerritoire>(`
    SELECT t.id, t.insee_code AS insee, t.name, t.zone_code AS zone, t.base_value AS baseValue,
      t.fortification_value AS fortification, t.is_capital AS isCapital, t.shield_until AS shieldUntil,
      t.building_slots AS slots, c.id AS communityId, c.name AS communityName, t.center_lat AS lat, t.center_lng AS lng,
      coalesce((SELECT sum(b.invested_cash) FROM buildings AS b WHERE b.territory_id = t.id), 0) AS invested,
      coalesce((
        SELECT sum(bt.slot_size) FROM buildings AS b JOIN building_types AS bt ON bt.id = b.building_type_id
        WHERE b.territory_id = t.id
      ), 0) AS used
    FROM territories AS t
    LEFT JOIN communities AS c ON c.id = t.community_id
    WHERE t.owner_id = ?
    ORDER BY t.is_capital DESC, t.acquired_at, t.id`);
  // Paires de mes communes qui se touchent (021) : de quoi former une communauté de communes.
  const voisines = db.prepare<[number, number], { insee: string; voisine: string }>(`
    SELECT a.insee_code AS insee, b.insee_code AS voisine
    FROM territory_neighbors AS n
    JOIN territories AS a ON a.id = n.territory_id
    JOIN territories AS b ON b.id = n.neighbor_id
    WHERE a.owner_id = ? AND b.owner_id = ?
    ORDER BY b.insee_code`);
  const lireChantiers = creerLecteurChantiers(db);
  const limite = db.prepare<[number], number>('SELECT max_territories FROM users WHERE id = ?').pluck();
  const lireRevenus = creerLecteurRevenus(db);

  return function lireMesTerritoires(moi: number, maintenant: number): MesTerritoires {
    const parCommune = Map.groupBy(lireChantiers(moi), (c) => c.territoryInsee);
    const revenus = lireRevenus(moi);
    const parVoisine = Map.groupBy(voisines.all(moi, moi), (v) => v.insee);
    const lignes = territoires.all(moi);
    const territories = lignes.map(
      (t): MonTerritoire => ({
        insee: t.insee,
        name: t.name,
        zone: t.zone,
        baseValue: t.baseValue,
        totalValue: valeurTerritoire(t.baseValue, t.invested, t.fortification),
        incomePerHour: revenuDuTerritoire(t.baseValue, revenus.get(t.id)?.batiments ?? [], maintenant),
        isCapital: t.isCapital === 1,
        shieldUntil: t.shieldUntil !== null && t.shieldUntil > maintenant ? t.shieldUntil : null,
        buildingSlots: { total: t.slots, used: t.used },
        works: parCommune.get(t.insee) ?? [],
        community: t.communityId !== null ? { id: t.communityId, name: t.communityName ?? '' } : null,
        neighbors: (parVoisine.get(t.insee) ?? []).map((v) => v.voisine),
        center: { lat: t.lat, lng: t.lng },
      }),
    );
    const communautes = new Set(lignes.flatMap((t) => (t.communityId !== null ? [t.communityId] : []))).size;
    return { territories, places: placesOccupees(lignes.length, communautes), max: limite.get(moi) ?? 0 };
  };
}
