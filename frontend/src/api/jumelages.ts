import type { JumelageReponse, ProposerJumelageCorps } from '@france-tycoon/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { envoyerJson } from './client.ts';

/** Jumelages (5.15) : proposer, accepter, terminer (refuser, annuler, rompre). Fiches et revenu sont relus. */
export function useJumelage() {
  const client = useQueryClient();
  const apres = () =>
    Promise.all([client.invalidateQueries({ queryKey: ['fiche'] }), client.invalidateQueries({ queryKey: ['moi'] })]);
  const proposer = useMutation({
    mutationFn: (corps: ProposerJumelageCorps) => envoyerJson<JumelageReponse>('/api/v1/twinnings', 'POST', corps),
    onSettled: apres,
  });
  const accepter = useMutation({
    mutationFn: (id: number) => envoyerJson<JumelageReponse>(`/api/v1/twinnings/${id}/accept`, 'POST'),
    onSettled: apres,
  });
  const terminer = useMutation({
    mutationFn: (id: number) => envoyerJson<undefined>(`/api/v1/twinnings/${id}`, 'DELETE'),
    onSettled: apres,
  });
  return { proposer, accepter, terminer };
}
