import { distanceKm, type FicheCommune, pctJumelage } from '@france-tycoon/shared';
import { useState } from 'react';
import { messageErreur } from '../api/client.ts';
import { useJumelage } from '../api/jumelages.ts';
import { useMesTerritoires } from '../api/territoires.ts';
import { boutonPrincipal, boutonSecondaire } from './Confirmer.tsx';

const encart = 'mt-3 flex flex-col gap-2 rounded-2xl bg-brume px-4 py-3 text-sm';

/** Jumelage (5.15) sur la fiche : celui en cours ou proposé, ou de quoi en proposer un à la commune d'un autre joueur. */
export function Jumelage({ fiche, connecte }: { fiche: FicheCommune; connecte: boolean }) {
  const { proposer, accepter, terminer } = useJumelage();
  const [ouvert, setOuvert] = useState(false);
  const [envoye, setEnvoye] = useState(false);
  const [rompre, setRompre] = useState(false);
  const [depuis, setDepuis] = useState('');
  const j = fiche.twinning;
  const aMoi = fiche.owner?.isMe ?? false;
  const peutProposer = connecte && !j && fiche.owner !== null && !aMoi;
  const { data } = useMesTerritoires(peutProposer && ouvert);
  // Aperçu du bonus : le serveur refait le calcul à la proposition.
  const choisie = data?.territories.find((t) => t.insee === depuis);
  const km = choisie ? Math.round(distanceKm(choisie.center, fiche.center)) : null;
  const enCours = [proposer, accepter, terminer];
  const occupe = enCours.some((m) => m.isPending);
  const erreur = enCours.find((m) => m.isError)?.error;
  const alerte = erreur ? (
    <p role="alert" className="text-danger">
      {messageErreur(erreur)}
    </p>
  ) : null;

  if (j) {
    const avec = `${j.partner.name}${j.partner.pseudo ? ` (${j.partner.pseudo})` : ''}`;
    let texte = `Jumelée avec ${avec}, à ${j.distanceKm} km : +${j.pct} % de revenu.`;
    if (j.status === 'proposed') {
      texte = j.incoming
        ? `${j.partner.pseudo ?? 'Un joueur'} propose de jumeler ${j.partner.name} avec ${fiche.name} (${j.distanceKm} km) : +${j.pct} % de revenu pour les deux.`
        : `Jumelage proposé à ${avec} (+${j.pct} %), en attente de réponse.`;
    }
    const fin = j.status === 'active' ? (rompre ? 'Oui, rompre' : 'Rompre') : j.incoming ? 'Refuser' : 'Annuler';
    return (
      <div className={encart}>
        <p>{texte}</p>
        {aMoi && (
          <div className="flex gap-2">
            {j.status === 'proposed' && j.incoming && (
              <button type="button" disabled={occupe} onClick={() => accepter.mutate(j.id)} className={boutonPrincipal}>
                Accepter
              </button>
            )}
            <button
              type="button"
              disabled={occupe}
              onClick={() => (j.status === 'active' && !rompre ? setRompre(true) : terminer.mutate(j.id))}
              className={boutonSecondaire}
            >
              {fin}
            </button>
          </div>
        )}
        {alerte}
      </div>
    );
  }
  if (!peutProposer) return null;
  if (envoye) return <p className={encart}>Proposition envoyée à {fiche.owner?.pseudo}.</p>;
  if (!ouvert) {
    return (
      <button
        type="button"
        onClick={() => {
          proposer.reset();
          setOuvert(true);
        }}
        className={`${boutonSecondaire} mt-3 w-full`}
      >
        Proposer un jumelage
      </button>
    );
  }
  return (
    <div className={encart}>
      <label className="flex flex-col gap-1">
        <span>Jumeler {fiche.name} avec ma commune :</span>
        <select
          value={depuis}
          onChange={(e) => setDepuis(e.target.value)}
          className="h-10 rounded-xl border border-encre/15 bg-fond px-2"
        >
          <option value="">Choisir…</option>
          {(data?.territories ?? []).map((t) => (
            <option key={t.insee} value={t.insee}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <p className="text-ardoise">
        {km === null
          ? `De +${pctJumelage(0)} à +${pctJumelage(Infinity)} % de revenu pour les deux communes : plus elles sont loin, plus ça rapporte.`
          : `À ${km} km : +${pctJumelage(km)} % de revenu pour les deux communes.`}{' '}
        Si {fiche.owner?.pseudo} accepte. Un seul jumelage par commune.
      </p>
      <div className="flex gap-2">
        <button type="button" onClick={() => setOuvert(false)} className={boutonSecondaire}>
          Annuler
        </button>
        <button
          type="button"
          disabled={!depuis || occupe}
          onClick={() => proposer.mutate({ from: depuis, to: fiche.insee }, { onSuccess: () => setEnvoye(true) })}
          className={boutonPrincipal}
        >
          Proposer
        </button>
      </div>
      {alerte}
    </div>
  );
}
