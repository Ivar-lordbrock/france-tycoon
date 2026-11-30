import type {
  AchatBoutiqueReponse,
  Blason,
  BlasonReponse,
  BoutiqueReponse,
  PortefeuilleReponse,
  SorteFete,
} from '@france-tycoon/shared';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { envoyerJson, lireJson } from './client.ts';
import { poserPortefeuille } from './territoires.ts';

/** Sous `moi` : relue avec le profil (achats, boosts en cours). Vide tant que la boutique est fermée. */
const CLE_BOUTIQUE = ['moi', 'boutique'] as const;

export function useBoutique(actif = true) {
  return useQuery({
    queryKey: CLE_BOUTIQUE,
    queryFn: ({ signal }) => lireJson<BoutiqueReponse>('/api/v1/shop/items', signal),
    enabled: actif,
    staleTime: 60_000,
    select: (b) => b.items,
  });
}

/** La boutique est ouverte quand au moins un objet est en vente (sinon fête et accélération sont cachées). */
export function useBoutiqueOuverte(actif = true): boolean {
  return (useBoutique(actif).data?.length ?? 0) > 0;
}

/** Les gemmes changent tout de suite à l'écran ; le profil, la file et la boutique sont relus. */
function apres(client: QueryClient, { wallet }: PortefeuilleReponse, insee?: string) {
  poserPortefeuille(client, wallet);
  return Promise.all([
    client.invalidateQueries({ queryKey: ['moi'] }),
    insee ? client.invalidateQueries({ queryKey: ['fiche', insee] }) : null,
  ]);
}

/** Acheter un objet. `cle` : une par confirmation, pour ne jamais payer deux fois. */
export function useAchatBoutique() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ sku, currency, cle }: { sku: string; currency: 'gems' | 'cash'; cle: string }) =>
      envoyerJson<AchatBoutiqueReponse>('/api/v1/shop/purchase', 'POST', { sku, currency }, { cle }),
    onSuccess: (reponse) =>
      Promise.all([
        apres(client, reponse),
        reponse.item.kind === 'marker_skin' ? client.invalidateQueries({ queryKey: ['carte', 'communes'] }) : null,
        reponse.item.kind === 'title' ? client.invalidateQueries({ queryKey: ['classement'] }) : null,
        reponse.item.kind === 'title' ? client.invalidateQueries({ queryKey: ['joueur'] }) : null,
      ]),
  });
}

/** Porter un de mes styles (ou aucun : `null`). La carte est relue : le contour change. */
export function useEquiper() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (corps: { sku: string | null; kind: 'marker_skin' | 'title' }) =>
      envoyerJson<BoutiqueReponse>('/api/v1/shop/equip', 'POST', corps),
    onSuccess: (reponse) => {
      client.setQueryData(CLE_BOUTIQUE, reponse);
      client.invalidateQueries({ queryKey: ['classement'] });
      client.invalidateQueries({ queryKey: ['joueur'] });
      return client.invalidateQueries({ queryKey: ['carte', 'communes'] });
    },
  });
}

/** Une fête dans une de mes communes ; l'intercommunale fait relire toutes les fiches (sa communauté). */
export function useFete() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ insee, kind, cle }: { insee: string; kind: SorteFete; cle: string }) =>
      envoyerJson<PortefeuilleReponse>('/api/v1/shop/festival', 'POST', { insee, kind }, { cle }),
    onSuccess: (reponse, { insee, kind }) =>
      Promise.all([
        apres(client, reponse, insee),
        kind === 'intercommunale' ? client.invalidateQueries({ queryKey: ['fiche'] }) : null,
      ]),
    onError: (_e, { insee }) => client.invalidateQueries({ queryKey: ['fiche', insee] }),
  });
}

/** Créer (payant la première fois) ou modifier mon blason : fiches, classement et profils sont relus. */
export function useBlason() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ blason, cle }: { blason: Blason; cle: string }) =>
      envoyerJson<BlasonReponse>('/api/v1/shop/coat-of-arms', 'PUT', blason, { cle }),
    onSuccess: (reponse) =>
      Promise.all([
        apres(client, reponse),
        client.invalidateQueries({ queryKey: ['fiche'] }),
        client.invalidateQueries({ queryKey: ['classement'] }),
        client.invalidateQueries({ queryKey: ['joueur'] }),
      ]),
  });
}

/** Finir un de mes chantiers tout de suite (2 dernières heures). La file relue fait relire la fiche. */
export function useAccelerer() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ buildingId, cle }: { buildingId: number; cle: string }) =>
      envoyerJson<PortefeuilleReponse>('/api/v1/shop/speedup', 'POST', { buildingId }, { cle }),
    onSuccess: (reponse) => apres(client, reponse),
    onError: () => client.invalidateQueries({ queryKey: ['moi'] }),
  });
}
