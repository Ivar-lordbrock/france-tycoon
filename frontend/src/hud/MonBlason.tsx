import {
  BLASON_PRIX_GEMMES,
  type Blason as DonneesBlason,
  EMAUX_BLASON,
  MEUBLES_BLASON,
  type MoiReponse,
  PARTITIONS_BLASON,
} from '@france-tycoon/shared';
import { type ReactNode, useState } from 'react';
import { useBlason } from '../api/boutique.ts';
import { messageErreur, nouvelleCle } from '../api/client.ts';
import { gemmes } from '../panels/boutique-texte.ts';
import { Confirmer, petitBouton } from '../panels/Confirmer.tsx';
import { Blason, EMAUX, MEUBLES, PARTITIONS } from './Blason.tsx';

const DEPART: DonneesBlason = { partition: 'coupe', colors: ['azur', 'or'], charge: 'coq' };
const choisi = 'ring-2 ring-surligneur';

/** En tête de la boutique : mon blason (le drapeau de mes communes), à créer une fois puis à modifier sans frais. */
export function MonBlason({ moi }: { moi: MoiReponse }) {
  const poser = useBlason();
  const [brouillon, setBrouillon] = useState<{ blason: DonneesBlason; cle: string } | null>(null);
  const actuel = moi.coatOfArms;
  const premier = actuel === null;

  if (!brouillon) {
    return (
      <section aria-label="Ton blason" className="flex items-center gap-3 rounded-2xl px-3 py-2.5">
        {actuel ? (
          <Blason blason={actuel} taille={40} />
        ) : (
          <span className="h-12 w-10 shrink-0 rounded-b-[50%] border-2 border-dashed border-encre/25" aria-hidden />
        )}
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Ton blason</p>
          <p className="text-sm text-ardoise">Le drapeau de tes communes, sur leur fiche et au classement.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            poser.reset();
            setBrouillon({ blason: actuel ?? DEPART, cle: nouvelleCle() });
          }}
          disabled={premier && moi.wallet.gems < BLASON_PRIX_GEMMES}
          className={`${petitBouton} border border-encre/15 tabular-nums hover:bg-brume`}
        >
          {premier ? gemmes(BLASON_PRIX_GEMMES) : 'Modifier'}
        </button>
      </section>
    );
  }

  const b = brouillon.blason;
  const changer = (c: Partial<DonneesBlason>) => setBrouillon({ ...brouillon, blason: { ...b, ...c } });
  return (
    <section aria-label="Ton blason" className="flex flex-col gap-3 rounded-2xl px-3 py-2.5">
      <div className="flex justify-center">
        <Blason blason={b} taille={88} titre="Aperçu de ton blason" />
      </div>
      <Rangee titre="Forme">
        {PARTITIONS_BLASON.map((p) => (
          <button
            key={p}
            type="button"
            aria-label={PARTITIONS[p]}
            aria-pressed={b.partition === p}
            onClick={() => changer({ partition: p })}
            className={`rounded-lg p-1 ${b.partition === p ? choisi : ''}`}
          >
            <Blason blason={{ ...b, partition: p, charge: 'aucun' }} taille={26} />
          </button>
        ))}
      </Rangee>
      {([0, 1] as const)
        .filter((i) => i === 0 || b.partition !== 'plein')
        .map((i) => (
          <Rangee key={i} titre={i === 0 ? 'Couleur 1' : 'Couleur 2'}>
            {EMAUX_BLASON.map((e) => (
              <button
                key={e}
                type="button"
                aria-label={EMAUX[e].nom}
                aria-pressed={b.colors[i] === e}
                onClick={() => changer({ colors: i === 0 ? [e, b.colors[1]] : [b.colors[0], e] })}
                className={`size-8 rounded-full border border-encre/20 ${b.colors[i] === e ? choisi : ''}`}
                style={{ background: EMAUX[e].couleur }}
              />
            ))}
          </Rangee>
        ))}
      <Rangee titre="Dessin">
        {MEUBLES_BLASON.map((m) => (
          <button
            key={m}
            type="button"
            aria-label={MEUBLES[m].nom}
            aria-pressed={b.charge === m}
            onClick={() => changer({ charge: m })}
            className={`grid size-9 place-items-center rounded-lg border border-encre/15 text-lg ${b.charge === m ? choisi : ''}`}
          >
            {MEUBLES[m].dessin || '∅'}
          </button>
        ))}
      </Rangee>
      <Confirmer
        titre={premier ? 'Créer ce blason ?' : 'Garder ce blason ?'}
        lignes={
          premier
            ? [
                ['Prix', gemmes(BLASON_PRIX_GEMMES)],
                ['Il te restera', gemmes(moi.wallet.gems - BLASON_PRIX_GEMMES)],
              ]
            : []
        }
        note={premier ? 'Payé une fois : tu pourras le changer ensuite sans payer.' : 'Sans frais.'}
        annuler="Annuler"
        valider={poser.isPending ? 'Enregistrement…' : premier ? 'Créer' : 'Enregistrer'}
        focusSur="valider"
        occupe={poser.isPending}
        erreur={poser.isError ? messageErreur(poser.error) : null}
        onAnnuler={() => setBrouillon(null)}
        onValider={() => poser.mutate(brouillon, { onSuccess: () => setBrouillon(null) })}
      />
    </section>
  );
}

function Rangee({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-1 text-xs font-semibold text-ardoise">{titre}</legend>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </fieldset>
  );
}
