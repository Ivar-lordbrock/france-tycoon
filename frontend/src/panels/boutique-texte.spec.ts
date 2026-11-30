import { describe, expect, it } from 'vitest';
import { effetObjet, etatObjet, gemmes } from './boutique-texte.ts';
import { entier } from './fiche-texte.ts';

describe('textes de la boutique', () => {
  it('dit ce que fait chaque objet', () => {
    expect(effetObjet({ kind: 'income_boost', durationSeconds: 86_400 })).toBe('Tout ton revenu monte pendant 1 j.');
    expect(effetObjet({ kind: 'build_queue_slot', durationSeconds: null })).toBe('Deux chantiers en même temps.');
  });

  it('montre un boost en cours, puis un objet déjà acheté', () => {
    expect(etatObjet({ owned: 1, maxPerUser: null, activeUntil: 10_000 }, 10_000 - 7_200)).toBe('En cours, encore 2 h');
    expect(etatObjet({ owned: 1, maxPerUser: null, activeUntil: 10_000 }, 10_000)).toBeNull();
    expect(etatObjet({ owned: 1, maxPerUser: 1, activeUntil: null }, 0)).toBe('Déjà à toi');
    expect(etatObjet({ owned: 0, maxPerUser: 1, activeUntil: null }, 0)).toBeNull();
  });

  it('accorde les gemmes', () => {
    expect([gemmes(1), gemmes(3), gemmes(1500)]).toEqual(['1 gemme', '3 gemmes', `${entier(1500)} gemmes`]);
  });
});
