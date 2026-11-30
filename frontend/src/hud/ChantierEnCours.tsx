import type { Chantier, FileConstruction } from '@france-tycoon/shared';
import { ACCELERATION_MAX_S, prixAcceleration } from '@france-tycoon/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useFileChantiers } from '../api/batiments.ts';
import { useAccelerer, useBoutiqueOuverte } from '../api/boutique.ts';
import { messageErreur, nouvelleCle } from '../api/client.ts';
import { useMoi } from '../api/compte.ts';
import { useMaintenant } from '../etat/horloge.ts';
import { allerALaCommune } from '../panels/aller-a-la-commune.ts';
import { avancement, minuteur } from '../panels/batiments-texte.ts';
import { gemmes } from '../panels/boutique-texte.ts';
import { Confirmer, petitBouton } from '../panels/Confirmer.tsx';

/** Quand un chantier quitte la file (fini ou arrêté), le profil (revenu, résumé) et sa fiche sont relus. */
function useSuiviChantiers(file: FileConstruction | undefined) {
  const client = useQueryClient();
  const avant = useRef<Chantier[] | null>(null);
  useEffect(() => {
    const precedents = avant.current;
    avant.current = file?.works ?? null;
    if (!precedents || !file) return;
    const partis = precedents.filter(
      (p) => !file.works.some((w) => w.buildingId === p.buildingId && w.targetLevel === p.targetLevel),
    );
    if (partis.length === 0) return;
    void client.invalidateQueries({ queryKey: ['moi'], exact: true });
    void client.invalidateQueries({ queryKey: ['moi', 'territoires'] });
    for (const p of partis) void client.invalidateQueries({ queryKey: ['fiche', p.territoryInsee] });
  }, [file, client]);
}

/** Toujours monté une fois connecté (même fenêtre fermée) : relit profil et fiches quand un chantier finit. */
export function SuiviChantiers() {
  const { data: file } = useFileChantiers(true);
  useSuiviChantiers(file);
  return null;
}

/** Fenêtre « Mes communes » : chantier en cours et temps restant ; un clic ouvre la commune sur ses bâtiments. */
export function ChantierEnCours({ possede, onChoisi }: { possede: number; onChoisi: () => void }) {
  const { data: file } = useFileChantiers(true);
  const maintenant = useMaintenant(1_000);
  const client = useQueryClient();

  if (!file || possede === 0) return null;
  if (file.works.length === 0) {
    return (
      <p className="px-3 py-2 text-sm text-ardoise">
        Aucun chantier en cours. Construis depuis l’onglet Bâtiments d’une de tes communes.
      </p>
    );
  }

  return (
    <ul aria-label="Chantiers en cours">
      {file.works.map((w) => {
        const restant = w.endsAt - maintenant;
        return (
          <li key={w.buildingId} className="flex flex-col">
            <button
              type="button"
              onClick={() => {
                onChoisi();
                void allerALaCommune(client, w.territoryInsee, { onglet: 'batiments' });
              }}
              className="block w-full rounded-2xl px-3 py-2 text-left hover:bg-brume/60"
            >
              <span className="flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate">
                  <span className="font-semibold">
                    {w.name} niv. {w.targetLevel}
                  </span>{' '}
                  <span className="text-ardoise">· {w.territoryName}</span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums">
                  {restant > 0 ? minuteur(restant) : 'Terminé'}
                </span>
              </span>
              <span className="mt-1 block h-1 overflow-hidden rounded-full bg-brume" aria-hidden="true">
                <span
                  className="block h-full rounded-full bg-surligneur"
                  style={{ width: `${avancement(w.startedAt, w.endsAt, maintenant) * 100}%` }}
                />
              </span>
            </button>
            <Accelerer buildingId={w.buildingId} restant={restant} />
          </li>
        );
      })}
    </ul>
  );
}

/** Boutique ouverte, 2 dernières heures d'un chantier : le finir tout de suite (le prix n'est qu'un aperçu). */
function Accelerer({ buildingId, restant }: { buildingId: number; restant: number }) {
  const ouverte = useBoutiqueOuverte();
  const { data: moi } = useMoi();
  const accelerer = useAccelerer();
  const [cle, setCle] = useState<string | null>(null);
  if (!ouverte || !moi || restant <= 0 || restant > ACCELERATION_MAX_S) return null;
  const prix = prixAcceleration(restant);

  if (cle) {
    return (
      <div className="px-3 pb-2">
        <Confirmer
          titre="Finir ce chantier tout de suite ?"
          lignes={[
            ['Prix', gemmes(prix)],
            ['Il te restera', gemmes(moi.wallet.gems - prix)],
          ]}
          note="1 gemme par tranche de 10 minutes qui reste."
          annuler="Annuler"
          valider={accelerer.isPending ? 'Chantier…' : 'Finir'}
          focusSur="valider"
          occupe={accelerer.isPending}
          erreur={accelerer.isError ? messageErreur(accelerer.error) : null}
          onAnnuler={() => setCle(null)}
          onValider={() => accelerer.mutate({ buildingId, cle }, { onSuccess: () => setCle(null) })}
        />
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => {
        accelerer.reset();
        setCle(nouvelleCle());
      }}
      disabled={moi.wallet.gems < prix}
      className={`${petitBouton} mx-3 mb-2 self-end border border-encre/15 tabular-nums hover:bg-brume`}
    >
      Finir maintenant · {gemmes(prix)}
    </button>
  );
}
