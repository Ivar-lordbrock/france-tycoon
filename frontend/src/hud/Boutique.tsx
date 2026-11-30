import type { MoiReponse, ObjetBoutique } from '@france-tycoon/shared';
import { useState } from 'react';
import { useAchatBoutique, useBoutique } from '../api/boutique.ts';
import { messageErreur, nouvelleCle } from '../api/client.ts';
import { useMaintenant } from '../etat/horloge.ts';
import { effetObjet, etatObjet, gemmes } from '../panels/boutique-texte.ts';
import { Confirmer, petitBouton } from '../panels/Confirmer.tsx';
import { tycoons } from '../panels/fiche-texte.ts';

type Choix = { sku: string; currency: 'gems' | 'cash'; cle: string } | null;

/** Fenêtre « Boutique » : les objets en vente, ce que j'ai déjà, et où trouver la fête et l'accélération. */
export function Boutique({ id, moi }: { id: string; moi: MoiReponse }) {
  const { data: objets } = useBoutique();
  const acheter = useAchatBoutique();
  const maintenant = useMaintenant(30_000);
  const [choix, setChoix] = useState<Choix>(null);

  if (!objets) return null;
  if (objets.length === 0) return <p className="px-3 py-2 text-sm text-ardoise">La boutique ouvre bientôt.</p>;

  const solde = (c: 'gems' | 'cash') => (c === 'gems' ? moi.wallet.gems : moi.wallet.cash);
  const prix = (o: ObjetBoutique, c: 'gems' | 'cash') => (c === 'gems' ? o.priceGems : o.priceCash) ?? 0;
  const texte = (n: number, c: 'gems' | 'cash') => (c === 'gems' ? gemmes(n) : tycoons(n));

  return (
    <div className="flex flex-col gap-1">
      <ul aria-labelledby={`${id}-titre`} className="flex flex-col">
        {objets.map((o) => {
          const etat = etatObjet(o, maintenant);
          const ouvert = choix?.sku === o.sku ? choix : null;
          return (
            <li key={o.sku} className="rounded-2xl px-3 py-2.5">
              <p className="font-semibold">{o.name}</p>
              <p className="text-sm text-ardoise">{effetObjet(o)}</p>
              {ouvert ? (
                <div className="mt-2">
                  <Confirmer
                    titre={`Acheter « ${o.name} » ?`}
                    lignes={[
                      ['Prix', texte(prix(o, ouvert.currency), ouvert.currency)],
                      ['Il te restera', texte(solde(ouvert.currency) - prix(o, ouvert.currency), ouvert.currency)],
                    ]}
                    note={effetObjet(o)}
                    annuler="Annuler"
                    valider={acheter.isPending ? 'Achat…' : 'Acheter'}
                    focusSur="valider"
                    occupe={acheter.isPending}
                    erreur={acheter.isError ? messageErreur(acheter.error) : null}
                    onAnnuler={() => setChoix(null)}
                    onValider={() => acheter.mutate(ouvert, { onSuccess: () => setChoix(null) })}
                  />
                </div>
              ) : etat ? (
                <p className="mt-1.5 text-sm font-semibold text-succes">{etat}</p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  {(['gems', 'cash'] as const)
                    .filter((c) => prix(o, c) > 0)
                    .map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => {
                          acheter.reset();
                          setChoix({ sku: o.sku, currency: c, cle: nouvelleCle() });
                        }}
                        disabled={solde(c) < prix(o, c)}
                        className={`${petitBouton} border border-encre/15 tabular-nums hover:bg-brume`}
                      >
                        {texte(prix(o, c), c)}
                      </button>
                    ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="px-3 pt-1 text-xs text-ardoise">
        Aussi en gemmes : une <b>fête</b> dans une de tes communes (sur sa fiche), et <b>finir un chantier</b> dans ses
        2 dernières heures (Mes communes). Les gemmes se gagnent avec les quêtes du jour.
      </p>
    </div>
  );
}
