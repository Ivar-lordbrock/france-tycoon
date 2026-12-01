import type { ChoisirParrainCorps, ParrainageReponse } from '@france-tycoon/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { envoyerJson, lireJson } from './client.ts';

/** Sous `moi` : relu avec le profil (une récompense de parrainage change les gemmes). */
const CLE_PARRAINAGE = ['moi', 'parrainage'] as const;

export function useParrainage() {
  return useQuery({
    queryKey: CLE_PARRAINAGE,
    queryFn: ({ signal }) => lireJson<ParrainageReponse>('/api/v1/me/referral', signal),
    staleTime: 60_000,
  });
}

/** Choisir son parrain (une fois, dans les 7 jours) ; s'il paie tout de suite, les gemmes sont relues. */
export function useChoisirParrain() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (corps: ChoisirParrainCorps) => envoyerJson<ParrainageReponse>('/api/v1/me/referral', 'POST', corps),
    onSuccess: (reponse) => {
      client.setQueryData(CLE_PARRAINAGE, reponse);
      return client.invalidateQueries({ queryKey: ['moi'] });
    },
  });
}
