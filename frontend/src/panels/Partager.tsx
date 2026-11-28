import { useState } from 'react';
import { boutonSecondaire } from './Confirmer.tsx';

/** Le texte partagé : la commune du joueur et une invitation (l'aperçu du lien montre la carte du jeu). */
export function messagePartage(nom: string): string {
  return `Je possède ${nom} sur Kadastr. Viens prendre ta commune avant les autres !`;
}

const ADRESSE = 'https://kadastr.fr/';

/**
 * « Partager ma commune » : la feuille de partage du téléphone si elle existe, sinon le texte et le lien
 * sont copiés. Annuler le partage n'affiche rien.
 */
export function BoutonPartager({ nom }: { nom: string }) {
  const [copie, setCopie] = useState(false);
  const partager = async () => {
    const texte = messagePartage(nom);
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Kadastr', text: texte, url: ADRESSE });
      } catch {
        // Partage annulé ou refusé : rien à dire.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(`${texte} ${ADRESSE}`);
      setCopie(true);
    } catch {
      // Presse-papiers bloqué : le bouton reste tel quel.
    }
  };
  return (
    <button type="button" onClick={partager} className={`${boutonSecondaire} w-full`}>
      {copie ? 'Message copié : colle-le à tes amis' : 'Partager ma commune'}
    </button>
  );
}
