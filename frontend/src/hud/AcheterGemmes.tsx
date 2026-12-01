import { IDS_PACKS_GEMMES, type IdPackGemmes, PACKS_GEMMES } from '@france-tycoon/shared';
import { useState } from 'react';
import { messageErreur } from '../api/client.ts';
import { useCommanderGemmes, usePaiements } from '../api/paiements.ts';
import { euros, gemmes } from '../panels/boutique-texte.ts';

/** En tête de la boutique : des gemmes en euros (Stripe). Caché tant que la vente n'est pas ouverte sur le serveur. */
export function AcheterGemmes() {
  const { data } = usePaiements();
  const commander = useCommanderGemmes();
  const [pack, setPack] = useState<IdPackGemmes | null>(null);
  const [renonce, setRenonce] = useState(false);
  if (!data?.enabled) return null;

  return (
    <section aria-label="Acheter des gemmes" className="flex flex-col gap-2 rounded-2xl px-3 py-2.5">
      <p className="font-semibold">Acheter des gemmes</p>
      <div className="grid grid-cols-2 gap-1.5">
        {IDS_PACKS_GEMMES.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={pack === id}
            onClick={() => setPack(id)}
            className={`rounded-xl border border-encre/15 px-3 py-2 text-left hover:bg-brume ${pack === id ? 'ring-2 ring-surligneur' : ''}`}
          >
            <span className="block font-semibold tabular-nums">{gemmes(PACKS_GEMMES[id].gemmes)}</span>
            <span className="text-sm text-ardoise tabular-nums">{euros(PACKS_GEMMES[id].centimes)}</span>
          </button>
        ))}
      </div>
      {pack && (
        <>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={renonce}
              onChange={(e) => setRenonce(e.target.checked)}
              className="mt-1 size-4 shrink-0"
            />
            Je veux mes gemmes tout de suite et je renonce à mon droit de rétractation de 14 jours.
          </label>
          <button
            type="button"
            disabled={!renonce || commander.isPending}
            onClick={() => commander.mutate({ pack, waiver: true })}
            className="relief h-10 px-4"
          >
            {commander.isPending ? 'Ouverture du paiement…' : `Payer ${euros(PACKS_GEMMES[pack].centimes)}`}
          </button>
          <p className="text-xs text-ardoise">
            Paiement sécurisé par Stripe. Les gemmes servent au style et au confort, jamais à gagner.
          </p>
        </>
      )}
      {commander.isError && (
        <p role="alert" className="text-sm text-danger">
          {messageErreur(commander.error)}
        </p>
      )}
    </section>
  );
}
