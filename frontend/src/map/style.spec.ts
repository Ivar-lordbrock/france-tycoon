import type { ProprietesCommuneCarte } from '@france-tycoon/shared';
import { describe, expect, it } from 'vitest';
import { bulleCommune, COULEURS, clair, styleCommune } from './style.ts';

const proprietes = (p: Partial<ProprietesCommuneCarte> = {}): ProprietesCommuneCarte => ({
  insee: '42218',
  name: 'Saint-Étienne',
  state: 'free',
  ownerColor: null,
  ownerPseudo: null,
  community: null,
  skin: null,
  ...p,
});

describe('style des communes', () => {
  it('laisse une commune libre transparente, avec un trait fin', () => {
    expect(styleCommune(proprietes())).toMatchObject({ color: COULEURS.encre, weight: 1, fillOpacity: 0 });
  });

  it('change le contour avec le style acheté, garde le fond du joueur, et laisse passer bouclier et OPA', () => {
    const sans = styleCommune(proprietes({ state: 'rival', ownerColor: '#dc2626' }));
    const eiffel = styleCommune(proprietes({ state: 'rival', ownerColor: '#dc2626', skin: 'phare_breton' }));
    expect(eiffel).toMatchObject({ color: '#f8fafc', dashArray: '10 4', fillColor: sans.fillColor });
    expect(eiffel.weight).toBe((sans.weight ?? 0) + 1);
    const bouclier = styleCommune(proprietes({ state: 'shield', ownerColor: '#dc2626', skin: 'phare_breton' }));
    expect(bouclier.color).toBe(COULEURS.bouclier);
    expect(styleCommune(proprietes({ state: 'mine', skin: 'inconnu' })).dashArray).toBeUndefined();
  });

  it('remplit plus une commune en communauté de communes', () => {
    const seule = styleCommune(proprietes({ state: 'mine', ownerColor: '#dc2626' }));
    const groupee = styleCommune(proprietes({ state: 'mine', ownerColor: '#dc2626', community: 'CC de Lyon' }));
    expect((groupee.fillOpacity ?? 0) - (seule.fillOpacity ?? 0)).toBeCloseTo(0.15);
  });

  it('éclaircit la couleur du joueur pour le fond sombre', () => {
    expect(clair('#dc2626')).toBe('#e87272');
    expect(clair('#000000')).toBe('#595959');
  });

  it('colore une commune possédée avec la couleur du joueur', () => {
    expect(styleCommune(proprietes({ state: 'rival', ownerColor: '#dc2626' }))).toMatchObject({
      color: '#e87272',
      fillColor: '#e87272',
      fillOpacity: 0.3,
    });
  });

  it('trace mes communes d’un contour épais, pour les distinguer d’un rival de couleur proche', () => {
    expect(styleCommune(proprietes({ state: 'mine', ownerColor: '#dc2626' }))).toMatchObject({
      color: '#e87272',
      weight: 3,
    });
  });

  it('distingue bouclier et OPA par un trait en tirets', () => {
    expect(styleCommune(proprietes({ state: 'shield', ownerColor: '#dc2626' }))).toMatchObject({
      color: COULEURS.bouclier,
      dashArray: '4 3',
    });
    expect(styleCommune(proprietes({ state: 'takeover' }))).toMatchObject({ color: COULEURS.opa, dashArray: '6 4' });
  });

  it('éclaire la commune survolée et cerne de jaune la commune choisie, sans cacher la couleur du joueur', () => {
    expect(styleCommune(proprietes(), { survolee: true })).toMatchObject({
      fillColor: COULEURS.encre,
      fillOpacity: 0.15,
    });
    expect(styleCommune(proprietes({ state: 'rival', ownerColor: '#dc2626' }), { selectionnee: true })).toMatchObject({
      color: COULEURS.surligneur,
      weight: 3,
      dashArray: undefined,
      fillColor: '#e87272',
    });
  });
});

describe('bulle des communes', () => {
  it('dit à qui est la commune', () => {
    expect(bulleCommune(proprietes())).toBe('Saint-Étienne · libre');
    expect(bulleCommune(proprietes({ state: 'mine', ownerPseudo: 'Moi' }))).toBe('Saint-Étienne · à toi');
    expect(bulleCommune(proprietes({ state: 'shield', ownerPseudo: 'Alice' }))).toBe(
      'Saint-Étienne · à Alice, sous bouclier',
    );
    expect(bulleCommune(proprietes({ state: 'takeover', ownerPseudo: 'Alice' }))).toBe('Saint-Étienne · OPA en cours');
    expect(bulleCommune(proprietes({ state: 'mine', community: 'Communauté de communes de Lyon' }))).toBe(
      'Saint-Étienne · à toi · Communauté de communes de Lyon',
    );
  });
});
