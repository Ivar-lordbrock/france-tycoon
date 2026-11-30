import type { Surface } from './geometrie.ts';

/** Clé entière d'un sommet au mètre près (5 décimales) : deux communes qui partagent ce sommet se touchent. */
function cle(lng: number, lat: number): number {
  return Math.round((lng + 180) * 1e5) * 4e7 + Math.round((lat + 90) * 1e5);
}

/**
 * Paires de communes limitrophes `[a, b]` (a < b, triées) : leurs contours IGN ont au moins `minSommets` sommets
 * en commun (une frontière, pas un simple point de contact). Les contours bruts de l'API Geo partagent
 * exactement les sommets de leurs frontières ; les contours simplifiés de la base, non.
 */
export function pairesVoisines(
  communes: Iterable<{ code: string; geometrie: Surface }>,
  minSommets = 2,
): Array<[string, string]> {
  const codes: string[] = [];
  // Plusieurs tables : une seule Map JavaScript ne dépasse pas 16,7 millions d'entrées.
  const sommets = Array.from({ length: 8 }, () => new Map<number, number | number[]>());
  const partages = new Map<number, number>(); // a × 100 000 + b → sommets en commun
  for (const { code, geometrie } of communes) {
    const i = codes.push(code) - 1;
    const vus = new Set<number>();
    const polygones = geometrie.type === 'Polygon' ? [geometrie.coordinates] : geometrie.coordinates;
    for (const anneaux of polygones) {
      for (const anneau of anneaux) {
        for (const [lng = 0, lat = 0] of anneau) {
          const k = cle(lng, lat);
          if (vus.has(k)) continue;
          vus.add(k);
          const table = sommets[k % sommets.length] as Map<number, number | number[]>;
          const deja = table.get(k);
          if (deja === undefined) {
            table.set(k, i);
            continue;
          }
          for (const a of typeof deja === 'number' ? [deja] : deja) {
            const p = a * 100_000 + i;
            partages.set(p, (partages.get(p) ?? 0) + 1);
          }
          if (typeof deja === 'number') table.set(k, [deja, i]);
          else deja.push(i);
        }
      }
    }
  }
  const paires: Array<[string, string]> = [];
  for (const [p, n] of partages) {
    if (n < minSommets) continue;
    const a = codes[Math.floor(p / 100_000)] as string;
    const b = codes[p % 100_000] as string;
    paires.push(a < b ? [a, b] : [b, a]);
  }
  return paires.sort(([a1, b1], [a2, b2]) => a1.localeCompare(a2) || b1.localeCompare(b2));
}
