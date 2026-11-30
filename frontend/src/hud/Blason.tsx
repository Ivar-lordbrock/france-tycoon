import type { Blason as DonneesBlason, EMAUX_BLASON, MEUBLES_BLASON, PARTITIONS_BLASON } from '@france-tycoon/shared';
import { useId } from 'react';

type Email = (typeof EMAUX_BLASON)[number];
type Meuble = (typeof MEUBLES_BLASON)[number];
type Partition = (typeof PARTITIONS_BLASON)[number];

/** Les émaux : leur couleur et leur nom (avec la couleur en clair). */
export const EMAUX: Record<Email, { couleur: string; nom: string }> = {
  or: { couleur: '#e9b824', nom: 'Or (jaune)' },
  argent: { couleur: '#e5e7eb', nom: 'Argent (blanc)' },
  gueules: { couleur: '#c8102e', nom: 'Gueules (rouge)' },
  azur: { couleur: '#1e4fd8', nom: 'Azur (bleu)' },
  sinople: { couleur: '#15803d', nom: 'Sinople (vert)' },
  sable: { couleur: '#1f2937', nom: 'Sable (noir)' },
  pourpre: { couleur: '#7e22ce', nom: 'Pourpre (violet)' },
};

export const PARTITIONS: Record<Partition, string> = {
  plein: 'Plein',
  coupe: 'Coupé',
  parti: 'Parti',
  tranche: 'Tranché',
  ecartele: 'Écartelé',
};

/** Les meubles : un emoji au centre de l'écu. */
export const MEUBLES: Record<Meuble, { dessin: string; nom: string }> = {
  aucun: { dessin: '', nom: 'Aucun' },
  coq: { dessin: '🐓', nom: 'Coq' },
  lion: { dessin: '🦁', nom: 'Lion' },
  fleur_de_lys: { dessin: '⚜️', nom: 'Fleur de lys' },
  cerf: { dessin: '🦌', nom: 'Cerf' },
  ancre: { dessin: '⚓', nom: 'Ancre' },
  etoile: { dessin: '⭐', nom: 'Étoile' },
  tour: { dessin: '🏰', nom: 'Tour' },
  epi: { dessin: '🌾', nom: 'Épi de blé' },
  couronne: { dessin: '👑', nom: 'Couronne' },
  arbre: { dessin: '🌳', nom: 'Arbre' },
  poisson: { dessin: '🐟', nom: 'Poisson' },
  grappe: { dessin: '🍇', nom: 'Grappe' },
  montagne: { dessin: '⛰️', nom: 'Montagne' },
  abeille: { dessin: '🐝', nom: 'Abeille' },
};

const ECU = 'M6 6 H94 V58 C94 88 72 104 50 114 C28 104 6 88 6 58 Z';

/** Un écu dessiné : `titre` le rend lisible aux lecteurs d'écran, sinon il est décoratif. */
export function Blason({
  blason,
  taille,
  titre,
  className = '',
}: {
  blason: DonneesBlason;
  taille: number;
  titre?: string;
  className?: string;
}) {
  const clip = `ecu-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [c1, c2] = blason.colors.map((e) => EMAUX[e].couleur);
  const dessin = MEUBLES[blason.charge].dessin;
  return (
    <svg
      viewBox="0 0 100 120"
      width={taille}
      height={(taille * 120) / 100}
      className={`shrink-0 ${className}`}
      role={titre ? 'img' : undefined}
      aria-label={titre}
      aria-hidden={titre ? undefined : true}
    >
      <clipPath id={clip}>
        <path d={ECU} />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        <rect width="100" height="120" fill={c1} />
        {blason.partition === 'coupe' && <rect y="60" width="100" height="60" fill={c2} />}
        {blason.partition === 'parti' && <rect x="50" width="50" height="120" fill={c2} />}
        {blason.partition === 'tranche' && <polygon points="0,0 100,120 0,120" fill={c2} />}
        {blason.partition === 'ecartele' && (
          <>
            <rect x="50" width="50" height="60" fill={c2} />
            <rect y="60" width="50" height="60" fill={c2} />
          </>
        )}
        {dessin && (
          <text x="50" y="62" fontSize="46" textAnchor="middle" dominantBaseline="central">
            {dessin}
          </text>
        )}
      </g>
      <path d={ECU} fill="none" stroke="rgb(0 0 0 / 0.45)" strokeWidth="5" />
    </svg>
  );
}
