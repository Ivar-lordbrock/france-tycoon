import {
  FETES,
  type FicheCommune,
  SORTES_FETE,
  type SorteFete,
  saisonDeLaSemaine,
  semaineParis,
} from '@france-tycoon/shared';
import { useState } from 'react';
import { useBoutiqueOuverte, useFete } from '../api/boutique.ts';
import { messageErreur, nouvelleCle } from '../api/client.ts';
import { useMaintenant } from '../etat/horloge.ts';
import { boutonFete, gemmes, noteFete } from './boutique-texte.ts';
import { boutonSecondaire, Confirmer } from './Confirmer.tsx';
import { duree } from './territoires-texte.ts';

/**
 * Sur la fiche d'une de mes communes : la fête en cours, ou les fêtes à organiser (boutique ouverte).
 * Intercommunale : seulement dans une communauté ; marché de Noël : seulement la semaine d'hiver.
 */
export function FeteLocale({ fiche, gemmesDispo }: { fiche: FicheCommune; gemmesDispo: number }) {
  const ouverte = useBoutiqueOuverte();
  const fete = useFete();
  const maintenant = useMaintenant(30_000);
  const [choix, setChoix] = useState<{ kind: SorteFete; cle: string } | null>(null);

  if (fiche.festival && fiche.festival.until > maintenant) {
    return (
      <p className="rounded-2xl bg-surligneur/10 px-4 py-2.5 text-sm font-semibold text-surligneur">
        Fête en cours : +{fiche.festival.pct} % de revenu ici, encore {duree(fiche.festival.until - maintenant)}.
      </p>
    );
  }
  if (!ouverte) return null;
  const communaute = fiche.community?.name ?? null;
  if (choix) {
    const { nom, prix } = FETES[choix.kind];
    return (
      <Confirmer
        titre={choix.kind === 'intercommunale' ? `${nom} : ${communaute} ?` : `${nom} à ${fiche.name} ?`}
        lignes={[
          ['Prix', gemmes(prix)],
          ['Il te restera', gemmes(gemmesDispo - prix)],
        ]}
        note={noteFete(choix.kind, communaute)}
        annuler="Annuler"
        valider={fete.isPending ? 'Fête…' : 'Organiser'}
        focusSur="valider"
        occupe={fete.isPending}
        erreur={fete.isError ? messageErreur(fete.error) : null}
        onAnnuler={() => setChoix(null)}
        onValider={() => fete.mutate({ insee: fiche.insee, ...choix }, { onSuccess: () => setChoix(null) })}
      />
    );
  }
  const hiver = saisonDeLaSemaine(semaineParis(maintenant)) === 'hiver';
  const sortes = SORTES_FETE.filter((s) => (s !== 'intercommunale' || communaute !== null) && (s !== 'noel' || hiver));
  return (
    <div className="grid grid-cols-2 gap-2">
      {sortes.map((s) => (
        <button
          key={s}
          type="button"
          onClick={() => {
            fete.reset();
            setChoix({ kind: s, cle: nouvelleCle() });
          }}
          disabled={gemmesDispo < FETES[s].prix}
          className={`${boutonSecondaire} h-auto min-h-10 py-1.5 text-sm tabular-nums`}
        >
          {boutonFete(s)}
        </button>
      ))}
    </div>
  );
}
