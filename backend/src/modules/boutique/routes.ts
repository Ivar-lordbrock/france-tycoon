import { achatBoutiqueCorpsSchema, achatBoutiqueReponseSchema, boutiqueReponseSchema } from '@france-tycoon/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { exigerJoueur } from '../auth/requete.ts';
import { cleIdempotence } from '../wallet/idempotence.ts';
import { creerBoutique } from './boutique.ts';

const maintenant = () => Math.floor(Date.now() / 1000);

/** Routes /shop (docs/04 § Boutique) : le catalogue pour tous, l'achat 🔒💰. */
export const routesBoutique: FastifyPluginAsyncZod = async (app) => {
  const boutique = creerBoutique(app.db);

  app.get('/items', { schema: { response: { 200: boutiqueReponseSchema } } }, (req) => ({
    items: boutique.catalogue(req.joueur?.id ?? null, maintenant()),
  }));

  app.post(
    '/purchase',
    { schema: { body: achatBoutiqueCorpsSchema, response: { 200: achatBoutiqueReponseSchema } } },
    (req) => {
      const moi = exigerJoueur(req);
      return boutique.acheter(moi, req.body.sku, req.body.currency, maintenant(), cleIdempotence(req, 'boutique', moi));
    },
  );
};
