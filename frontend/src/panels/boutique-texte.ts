import {
  FETE_PCT,
  FETE_PCT_HAUTE_SAISON,
  FETE_PCT_INTERCOMMUNALE,
  FETES,
  NOEL_PCT,
  NOEL_PCT_MONTAGNE,
  type ObjetBoutique,
  type SorteFete,
} from '@france-tycoon/shared';
import { entier } from './fiche-texte.ts';
import { duree } from './territoires-texte.ts';

// Ce ne sont que des aperçus : le serveur recalcule tout au moment de payer (CLAUDE.md).

export const gemmes = (n: number) => `${entier(n)} gemme${n > 1 ? 's' : ''}`;

/** Un prix en euros : 199 → « 1,99 € ». */
export const euros = (centimes: number) => `${(centimes / 100).toFixed(2).replace('.', ',')} €`;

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

/** Le bouton d'une fête sur la fiche. */
export function boutonFete(sorte: SorteFete): string {
  const nom = sorte === 'locale' ? 'Organiser une fête' : sorte === 'longue' ? 'Grande fête (48 h)' : FETES[sorte].nom;
  return `${nom} · ${gemmes(FETES[sorte].prix)}`;
}

/** Ce que fait une fête, en une phrase ; `communaute` : le nom de la communauté de la commune. */
export function noteFete(sorte: SorteFete, communaute: string | null): string {
  const pendant = duree(FETES[sorte].dureeS);
  switch (sorte) {
    case 'locale':
    case 'longue':
      return `+${FETE_PCT} % de revenu sur cette commune pendant ${pendant} (+${FETE_PCT_HAUTE_SAISON} % si c’est sa haute saison).`;
    case 'noel':
      return `+${NOEL_PCT} % de revenu sur cette commune pendant ${pendant} (+${NOEL_PCT_MONTAGNE} % en montagne). Seulement en hiver.`;
    case 'intercommunale':
      return `+${FETE_PCT_INTERCOMMUNALE} % de revenu sur chaque commune de ${communaute ?? 'la communauté'} pendant ${pendant}.`;
  }
}

/** Pourquoi on ne peut pas l'acheter maintenant ; `null` s'il est en vente pour moi. */
export function etatObjet(o: Pick<ObjetBoutique, 'owned' | 'maxPerUser' | 'activeUntil'>, maintenant: number) {
  if (o.activeUntil !== null && o.activeUntil > maintenant)
    return `En cours, encore ${duree(o.activeUntil - maintenant)}`;
  if (o.maxPerUser !== null && o.owned >= o.maxPerUser) return 'Déjà à toi';
  return null;
}
