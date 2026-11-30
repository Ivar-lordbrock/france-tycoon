import { describe, expect, it } from 'vitest';
import { carre } from './fixtures.ts';
import { pairesVoisines } from './voisins.ts';

describe('communes limitrophes', () => {
  it('relie les communes qui partagent une frontière, pas un simple coin ni une commune au loin', () => {
    // A B
    // C D   (A et D, B et C se touchent seulement par un coin) ; E est loin.
    const communes = [
      { code: '00003', geometrie: carre(2, 45, 0.1) }, // C
      { code: '00004', geometrie: carre(2.1, 45, 0.1) }, // D
      { code: '00001', geometrie: carre(2, 45.1, 0.1) }, // A
      { code: '00002', geometrie: carre(2.1, 45.1, 0.1) }, // B
      { code: '00005', geometrie: carre(5, 48, 0.1) }, // E
    ];

    expect(pairesVoisines(communes)).toEqual([
      ['00001', '00002'],
      ['00001', '00003'],
      ['00002', '00004'],
      ['00003', '00004'],
    ]);
  });

  it('lit aussi les multipolygones (une commune en plusieurs morceaux)', () => {
    const ile = carre(10, 40, 0.1).coordinates;
    const terre = carre(2, 45, 0.1).coordinates;
    const communes = [
      { code: '00001', geometrie: { type: 'MultiPolygon' as const, coordinates: [ile, terre] } },
      { code: '00002', geometrie: carre(2.1, 45, 0.1) },
    ];

    expect(pairesVoisines(communes)).toEqual([['00001', '00002']]);
  });
});
