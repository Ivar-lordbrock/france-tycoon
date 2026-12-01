import { describe, expect, it } from 'vitest';
import { boutonFete, effetObjet, etatObjet, euros, gemmes, noteFete } from './boutique-texte.ts';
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

  it('décrit les 4 fêtes', () => {
    expect(boutonFete('locale')).toBe('Organiser une fête · 15 gemmes');
    expect(boutonFete('longue')).toBe('Grande fête (48 h) · 25 gemmes');
    expect(noteFete('longue', null)).toBe(
      '+30 % de revenu sur cette commune pendant 2 j (+45 % si c’est sa haute saison).',
    );
    expect(noteFete('noel', null)).toMatch(/^\+35 % .* \(\+50 % en montagne\)\. Seulement en hiver\.$/);
    expect(noteFete('intercommunale', 'CC du Bocage')).toBe(
      '+20 % de revenu sur chaque commune de CC du Bocage pendant 1 j.',
    );
  });

  it('écrit les prix en euros', () => {
    expect(euros(199)).toBe('1,99 €');
    expect(euros(1_999)).toBe('19,99 €');
  });

  it('accorde les gemmes', () => {
    expect([gemmes(1), gemmes(3), gemmes(1500)]).toEqual(['1 gemme', '3 gemmes', `${entier(1500)} gemmes`]);
  });
});
