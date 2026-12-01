import {
  PARRAINAGE_COMMUNES,
  PARRAINAGE_GEMMES,
  PARRAINAGE_MAX_FILLEULS,
  type ParrainageReponse,
  PSEUDO_MAX,
} from '@france-tycoon/shared';
import { type FormEvent, useState } from 'react';
import { messageErreur } from '../api/client.ts';
import { useChoisirParrain, useParrainage } from '../api/parrainage.ts';

/** « 2 filleuls, dont 1 qui t'a rapporté des gemmes » ; rien sans filleul. */
export function texteFilleuls({ referees, rewardedReferees }: ParrainageReponse): string | null {
  if (referees === 0) return null;
  const tous = `${referees} filleul${referees > 1 ? 's' : ''} sur ${PARRAINAGE_MAX_FILLEULS}`;
  if (rewardedReferees === 0) return `${tous}, pas encore à ${PARRAINAGE_COMMUNES} communes.`;
  return `${tous}, dont ${rewardedReferees} qui t’${rewardedReferees > 1 ? 'ont' : 'a'} rapporté des gemmes.`;
}

/** Parrainage (docs/05 § 5.16), dans le profil : mon pseudo à donner, et mon parrain à choisir pendant 7 jours. */
export function Parrainage({ pseudo }: { pseudo: string }) {
  const { data } = useParrainage();
  const choisir = useChoisirParrain();
  const [nom, setNom] = useState('');
  if (!data) return null;

  const peutChoisir = data.referrer === null && Date.now() / 1000 < data.chooseUntil;
  const filleuls = texteFilleuls(data);
  const valider = (e: FormEvent) => {
    e.preventDefault();
    if (nom.trim().length >= 3) choisir.mutate({ pseudo: nom.trim() });
  };

  return (
    <section aria-label="Parrainage" className="flex flex-col gap-2 border-t border-encre/10 p-3 text-sm">
      <p className="font-semibold">Parrainage</p>
      <p className="text-ardoise">
        Invite un ami : il tape ton pseudo <strong className="text-encre">{pseudo}</strong> dans son profil. Quand il a{' '}
        {PARRAINAGE_COMMUNES} communes, vous recevez {PARRAINAGE_GEMMES} gemmes chacun.
      </p>
      {filleuls && <p>{filleuls}</p>}
      {data.referrer && (
        <p>
          Ton parrain : <strong>{data.referrer}</strong>
          {data.rewarded ? ' · gemmes reçues' : ''}
        </p>
      )}
      {peutChoisir && (
        <form onSubmit={valider} className="flex items-end gap-2">
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs font-semibold text-ardoise">
            Un ami t’a invité ? (jusqu’au{' '}
            {new Date(data.chooseUntil * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })})
            <input
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              maxLength={PSEUDO_MAX}
              placeholder="Son pseudo"
              className="h-10 rounded-xl border border-encre/15 px-3 text-base font-normal text-encre outline-none focus:border-encre focus:ring-2 focus:ring-surligneur"
            />
          </label>
          <button type="submit" disabled={nom.trim().length < 3 || choisir.isPending} className="relief h-10 px-4">
            Valider
          </button>
        </form>
      )}
      {choisir.isError && (
        <p role="alert" className="text-danger">
          {messageErreur(choisir.error)}
        </p>
      )}
    </section>
  );
}
