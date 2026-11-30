import { COMMUNES_PAR_COMMUNAUTE, type MonTerritoire, PLACES_RENDUES_COMMUNAUTE } from '@france-tycoon/shared';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { messageErreur } from '../api/client.ts';
import { useCreerCommunaute, useDissoudreCommunaute, useMesTerritoires } from '../api/territoires.ts';
import { etapeEnCours, useFaireEtape, useTutoriel } from '../api/tutoriel.ts';
import { useMaintenant } from '../etat/horloge.ts';
import { allerALaCommune } from './aller-a-la-commune.ts';
import { boutonPrincipal, boutonSecondaire } from './Confirmer.tsx';
import { tycoons } from './fiche-texte.ts';
import { communautesDe, detailsTerritoire, etatRegroupement } from './territoires-texte.ts';

/**
 * Mes communes, capitale d'abord. Un clic ouvre la fiche et amène la carte dessus.
 * « Regrouper » : on coche 4 communes qui se touchent pour en faire une communauté de communes (5.14).
 */
export function MesTerritoires({ id, onChoisi }: { id: string; onChoisi: () => void }) {
  const { data, isPending, isError } = useMesTerritoires(true);
  const maintenant = useMaintenant(30_000);
  const client = useQueryClient();
  // `null` : liste normale ; sinon les codes INSEE cochés pour une communauté.
  const [choix, setChoix] = useState<string[] | null>(null);
  const [aDissoudre, setADissoudre] = useState<number | null>(null);
  const creer = useCreerCommunaute();
  const dissoudre = useDissoudreCommunaute();
  // Tutoriel (lu dans le cache, sans requête) : toucher « Regrouper » valide l'étape qui le montre.
  const { data: tutoriel } = useTutoriel(false);
  const faireEtape = useFaireEtape();
  const regrouper = () => {
    setChoix([]);
    if (etapeEnCours(tutoriel)?.key === 'regrouper') faireEtape.mutate('regrouper');
  };

  const choisir = (t: MonTerritoire) => {
    onChoisi();
    void allerALaCommune(client, t.insee, { zone: t.zone });
  };

  let contenu: ReactNode;
  if (isPending) contenu = <p className="p-3 text-sm text-ardoise">Chargement…</p>;
  else if (isError)
    contenu = <p className="p-3 text-sm text-ardoise">Liste indisponible : le serveur ne répond pas.</p>;
  else if (data.territories.length === 0) {
    contenu = (
      <p className="p-3 text-sm text-ardoise">
        Tu n’as pas encore de commune. Choisis une commune libre sur la carte : sa fiche te dit si tu peux l’acheter.
      </p>
    );
  } else if (choix) {
    const libres = data.territories.filter((t) => t.community === null);
    const etat = etatRegroupement(choix, data.territories);
    const basculer = (insee: string) =>
      setChoix(choix.includes(insee) ? choix.filter((code) => code !== insee) : [...choix, insee]);
    contenu = (
      <>
        <div className="px-3 pt-2">
          <p className="text-sm">{etat.message}</p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className={boutonPrincipal}
              disabled={!etat.pret || creer.isPending}
              onClick={() => creer.mutate(choix, { onSuccess: () => setChoix(null) })}
            >
              {creer.isPending ? 'Création…' : 'Créer la communauté'}
            </button>
            <button
              type="button"
              className={boutonSecondaire}
              onClick={() => {
                setChoix(null);
                creer.reset();
              }}
            >
              Annuler
            </button>
          </div>
          {creer.isError && (
            <p role="alert" className="mt-2 text-sm text-danger">
              {messageErreur(creer.error)}
            </p>
          )}
        </div>
        <ul className="py-1">
          {libres.map((t) => {
            const coche = choix.includes(t.insee);
            return (
              <li key={t.insee}>
                <label className="flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2 hover:bg-brume/60">
                  <input
                    type="checkbox"
                    className="size-4 accent-surligneur"
                    checked={coche}
                    disabled={!coche && choix.length >= COMMUNES_PAR_COMMUNAUTE}
                    onChange={() => basculer(t.insee)}
                  />
                  <span className="truncate font-semibold">{t.name}</span>
                </label>
              </li>
            );
          })}
        </ul>
      </>
    );
  } else {
    const libres = data.territories.filter((t) => t.community === null).length;
    const communautes = communautesDe(data.territories);
    contenu = (
      <>
        {communautes.length > 0 && (
          <ul className="border-b border-encre/10 px-3 py-2">
            {communautes.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2 py-1 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">{c.name}</span>
                  <span className="block text-xs text-ardoise">
                    {c.membres.join(', ')} : {COMMUNES_PAR_COMMUNAUTE - PLACES_RENDUES_COMMUNAUTE} places
                  </span>
                </span>
                {aDissoudre === c.id ? (
                  <>
                    <button
                      type="button"
                      className={boutonSecondaire}
                      disabled={dissoudre.isPending}
                      onClick={() => dissoudre.mutate(c.id, { onSettled: () => setADissoudre(null) })}
                    >
                      Oui, dissoudre
                    </button>
                    <button type="button" className={boutonSecondaire} onClick={() => setADissoudre(null)}>
                      Non
                    </button>
                  </>
                ) : (
                  <button type="button" className={boutonSecondaire} onClick={() => setADissoudre(c.id)}>
                    Dissoudre
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {dissoudre.isError && (
          <p role="alert" className="px-3 pt-2 text-sm text-danger">
            {messageErreur(dissoudre.error)}
          </p>
        )}
        {libres >= COMMUNES_PAR_COMMUNAUTE && (
          <div className="px-3 pt-2">
            <button
              type="button"
              data-tuto="regroup-button"
              className={`${boutonSecondaire} w-full`}
              onClick={regrouper}
            >
              Regrouper {COMMUNES_PAR_COMMUNAUTE} communes voisines
            </button>
          </div>
        )}
        <ul className="py-1">
          {data.territories.map((t) => (
            <li key={t.insee}>
              <button
                type="button"
                onClick={() => choisir(t)}
                className="flex w-full flex-col gap-0.5 rounded-2xl px-3 py-2 text-left hover:bg-brume/60"
              >
                <span className="flex w-full items-center gap-2">
                  <span className="truncate font-semibold">{t.name}</span>
                  {t.isCapital && (
                    <span className="shrink-0 rounded bg-surligneur px-1.5 py-0.5 text-xs font-semibold text-fond">
                      Capitale
                    </span>
                  )}
                  <span className="ml-auto shrink-0 text-sm tabular-nums">{tycoons(t.incomePerHour)}/h</span>
                </span>
                <span className="text-xs text-ardoise">{detailsTerritoire(t, maintenant)}</span>
                {t.community && <span className="text-xs font-semibold">{t.community.name}</span>}
              </button>
            </li>
          ))}
        </ul>
      </>
    );
  }

  return <div id={id}>{contenu}</div>;
}
