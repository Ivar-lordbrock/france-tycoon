import type { ObjetBoutique } from '@france-tycoon/shared';
import { entier } from './fiche-texte.ts';
import { duree } from './territoires-texte.ts';

// Ce ne sont que des aperçus : le serveur recalcule tout au moment de payer (CLAUDE.md).

export const gemmes = (n: number) => `${entier(n)} gemme${n > 1 ? 's' : ''}`;

/** Ce que fait l'objet, en une phrase. */
export function effetObjet(o: Pick<ObjetBoutique, 'kind' | 'durationSeconds'>): string {
  switch (o.kind) {
    case 'income_boost':
      return `Tout ton revenu monte pendant ${duree(o.durationSeconds ?? 0)}.`;
    case 'build_queue_slot':
      return 'Deux chantiers en même temps.';
    case 'territory_slot':
      return 'Une commune de plus dans ta limite.';
    case 'marker_skin':
      return 'Un nouveau style pour tes communes sur la carte.';
    case 'title':
      return 'À côté de ton nom, au classement et sur ton profil.';
  }
}

/** Pourquoi on ne peut pas l'acheter maintenant ; `null` s'il est en vente pour moi. */
export function etatObjet(o: Pick<ObjetBoutique, 'owned' | 'maxPerUser' | 'activeUntil'>, maintenant: number) {
  if (o.activeUntil !== null && o.activeUntil > maintenant)
    return `En cours, encore ${duree(o.activeUntil - maintenant)}`;
  if (o.maxPerUser !== null && o.owned >= o.maxPerUser) return 'Déjà à toi';
  return null;
}
