import type { LigneBoutiqueAdmin } from '@france-tycoon/shared';
import { useState } from 'react';
import { useActionAdmin, useBoutiqueAdmin } from '../api/admin.ts';
import { messageErreur } from '../api/client.ts';
import { gemmes } from '../panels/boutique-texte.ts';
import { petitBouton } from '../panels/Confirmer.tsx';
import { entier, tycoons } from '../panels/fiche-texte.ts';
import { champ } from './Joueurs.tsx';
import { Section } from './VueEnsemble.tsx';

/** Boutique (admins) : ventes par objet, en vente ou non, prix changés sans redéployer. Tout va à l'audit. */
export function BoutiqueAdmin() {
  const { data } = useBoutiqueAdmin();
  const action = useActionAdmin();
  if (!data) return null;
  const { festivals: f, speedups: a } = data;

  return (
    <Section titre="Boutique">
      <p className="mb-2.5 text-sm text-ardoise">
        Fermée tant qu’aucun objet n’est en vente. Fêtes : {entier(f.count)} ({gemmes(f.gems)}) · Accélérations :{' '}
        {entier(a.count)} ({gemmes(a.gems)}).
      </p>
      <div className="panneau overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-ardoise">
            <tr className="border-b border-encre/10">
              <th className="px-4 py-2.5 font-semibold">Objet</th>
              <th className="px-4 py-2.5 font-semibold">En vente</th>
              <th className="px-4 py-2.5 font-semibold">Prix gemmes</th>
              <th className="px-4 py-2.5 font-semibold">Prix ₮</th>
              <th className="px-4 py-2.5 font-semibold" />
              <th className="px-4 py-2.5 text-right font-semibold">Ventes</th>
              <th className="px-4 py-2.5 text-right font-semibold">Dépensé</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((o) => (
              // Une clé qui change avec les prix : après l'enregistrement, les champs repartent des valeurs du serveur.
              <Ligne key={`${o.sku}-${o.priceGems}-${o.priceCash}`} o={o} />
            ))}
          </tbody>
        </table>
      </div>
      {action.isError && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {messageErreur(action.error)}
        </p>
      )}
    </Section>
  );
}

const versPrix = (texte: string) => (texte.trim() === '' ? null : Number(texte));

function Ligne({ o }: { o: LigneBoutiqueAdmin }) {
  const action = useActionAdmin();
  const [g, setG] = useState(o.priceGems?.toString() ?? '');
  const [c, setC] = useState(o.priceCash?.toString() ?? '');
  const change = versPrix(g) !== o.priceGems || versPrix(c) !== o.priceCash;
  const url = `shop/${o.sku}`;

  return (
    <tr className="border-b border-encre/10 last:border-0">
      <td className="px-4 py-2.5 font-semibold">{o.name}</td>
      <td className="px-4 py-2.5">
        <input
          type="checkbox"
          checked={o.isActive}
          onChange={(e) => action.mutate({ methode: 'PATCH', url, corps: { isActive: e.target.checked } })}
          disabled={action.isPending}
          aria-label={`${o.name} en vente`}
          className="size-5 accent-surligneur"
        />
      </td>
      <td className="px-4 py-2.5">
        <input
          inputMode="numeric"
          value={g}
          onChange={(e) => setG(e.target.value.replace(/\D/g, ''))}
          aria-label={`Prix en gemmes de ${o.name}`}
          className={`${champ} w-24`}
        />
      </td>
      <td className="px-4 py-2.5">
        <input
          inputMode="numeric"
          value={c}
          onChange={(e) => setC(e.target.value.replace(/\D/g, ''))}
          aria-label={`Prix en ₮ de ${o.name}`}
          className={`${champ} w-32`}
        />
      </td>
      <td className="px-4 py-2.5">
        <button
          type="button"
          disabled={!change || action.isPending}
          onClick={() =>
            action.mutate({ methode: 'PATCH', url, corps: { priceGems: versPrix(g), priceCash: versPrix(c) } })
          }
          className={`${petitBouton} border border-encre/15 hover:bg-brume`}
        >
          Enregistrer
        </button>
        {action.isError && (
          <span role="alert" className="ml-2 text-danger">
            {messageErreur(action.error)}
          </span>
        )}
      </td>
      <td className="px-4 py-2.5 text-right tabular-nums">{entier(o.sold)}</td>
      <td className="px-4 py-2.5 text-right tabular-nums text-ardoise">
        {[o.gemsSpent > 0 && gemmes(o.gemsSpent), o.cashSpent > 0 && tycoons(o.cashSpent)]
          .filter(Boolean)
          .join(' · ') || '—'}
      </td>
    </tr>
  );
}
