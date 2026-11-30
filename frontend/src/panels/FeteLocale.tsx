import {
  FETE_DUREE_S,
  FETE_PCT,
  FETE_PCT_HAUTE_SAISON,
  FETE_PRIX_GEMMES,
  type FicheCommune,
} from '@france-tycoon/shared';
import { useState } from 'react';
import { useBoutiqueOuverte, useFete } from '../api/boutique.ts';
import { messageErreur, nouvelleCle } from '../api/client.ts';
import { useMaintenant } from '../etat/horloge.ts';
import { gemmes } from './boutique-texte.ts';
import { boutonSecondaire, Confirmer } from './Confirmer.tsx';
import { duree } from './territoires-texte.ts';

/** Sur la fiche d'une de mes communes : la fête en cours, ou le bouton pour en organiser une (boutique ouverte). */
export function FeteLocale({ fiche, gemmesDispo }: { fiche: FicheCommune; gemmesDispo: number }) {
  const ouverte = useBoutiqueOuverte();
  const fete = useFete();
  const maintenant = useMaintenant(30_000);
  const [cle, setCle] = useState<string | null>(null);

  if (fiche.festival && fiche.festival.until > maintenant) {
    return (
      <p className="rounded-2xl bg-surligneur/10 px-4 py-2.5 text-sm font-semibold text-surligneur">
        Fête en cours : +{fiche.festival.pct} % de revenu ici, encore {duree(fiche.festival.until - maintenant)}.
      </p>
    );
  }
  if (!ouverte) return null;
  if (cle) {
    return (
      <Confirmer
        titre={`Une fête à ${fiche.name} ?`}
        lignes={[
          ['Prix', gemmes(FETE_PRIX_GEMMES)],
          ['Il te restera', gemmes(gemmesDispo - FETE_PRIX_GEMMES)],
        ]}
        note={`+${FETE_PCT} % de revenu sur cette commune pendant ${duree(FETE_DUREE_S)} (+${FETE_PCT_HAUTE_SAISON} % si c’est sa haute saison).`}
        annuler="Annuler"
        valider={fete.isPending ? 'Fête…' : 'Organiser'}
        focusSur="valider"
        occupe={fete.isPending}
        erreur={fete.isError ? messageErreur(fete.error) : null}
        onAnnuler={() => setCle(null)}
        onValider={() => fete.mutate({ insee: fiche.insee, cle }, { onSuccess: () => setCle(null) })}
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => {
        fete.reset();
        setCle(nouvelleCle());
      }}
      disabled={gemmesDispo < FETE_PRIX_GEMMES}
      className={`${boutonSecondaire} w-full tabular-nums`}
    >
      Organiser une fête · {gemmes(FETE_PRIX_GEMMES)}
    </button>
  );
}
