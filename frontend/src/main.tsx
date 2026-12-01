import '@fontsource-variable/archivo/wdth.css';
import 'leaflet/dist/leaflet.css';
import './index.css';
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { messageErreur } from './api/client.ts';
import { ajouterToast } from './etat/toasts.ts';
import { FeuilleDeRoute } from './FeuilleDeRoute.tsx';

// Chargé à part : les joueurs ne téléchargent jamais le code du dashboard.
const Admin = lazy(() => import('./admin/Admin.tsx').then((m) => ({ default: m.Admin })));

const client = new QueryClient({
  defaultOptions: { queries: { retry: 2, refetchOnWindowFocus: false } },
  // Une relecture en arrière-plan qui échoue (l'écran garde l'ancienne valeur) : on le dit en petit message.
  // Le premier chargement raté s'affiche à sa place, et une action refusée à côté de son bouton.
  queryCache: new QueryCache({
    onError: (erreur, query) => {
      if (query.state.data !== undefined) ajouterToast({ texte: messageErreur(erreur), ton: 'erreur' });
    },
  }),
});

const racine = document.getElementById('racine');
if (!racine) throw new Error('Élément #racine absent de index.html');

// shortcut: deux autres pages, choisies par l'adresse (Caddy et Vite servent index.html partout) ; passer à un routeur s'il en vient d'autres.
const chemin = location.pathname.replace(/\/$/, '');
const Page = chemin === '/roadmap' ? FeuilleDeRoute : chemin === '/admin' ? Admin : App;

// Retour de la page de paiement Stripe : un petit message, l'adresse redevient propre, les gemmes sont relues.
const paiement = new URLSearchParams(location.search).get('paiement');
if (paiement) {
  ajouterToast({
    texte: paiement === 'ok' ? 'Paiement reçu : tes gemmes arrivent.' : 'Paiement annulé : rien n’a été payé.',
    ton: 'info',
  });
  history.replaceState(null, '', location.pathname);
  setTimeout(() => client.invalidateQueries({ queryKey: ['moi'] }), 5_000);
}

createRoot(racine).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <Suspense fallback={null}>
        <Page />
      </Suspense>
    </QueryClientProvider>
  </StrictMode>,
);
