import type { CommandeGemmesCorps, CommandeGemmesReponse, PaiementsEtat } from '@france-tycoon/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { envoyerJson, lireJson } from './client.ts';

/** La vente de gemmes en euros est-elle ouverte (clés Stripe posées sur le serveur) ? */
export function usePaiements() {
  return useQuery({
    queryKey: ['paiements'],
    queryFn: ({ signal }) => lireJson<PaiementsEtat>('/api/v1/payments', signal),
    staleTime: 10 * 60_000,
  });
}

/** Commande un pack, puis envoie le joueur sur la page de paiement Stripe. */
export function useCommanderGemmes() {
  return useMutation({
    mutationFn: (corps: CommandeGemmesCorps) =>
      envoyerJson<CommandeGemmesReponse>('/api/v1/payments/checkout', 'POST', corps),
    onSuccess: ({ url }) => window.location.assign(url),
  });
}
