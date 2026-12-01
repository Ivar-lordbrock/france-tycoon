import { commandeGemmesCorpsSchema, commandeGemmesReponseSchema, paiementsEtatSchema } from '@france-tycoon/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { exigerJoueur } from '../auth/requete.ts';
import { creerPaiements, type OptionsPaiements } from './paiements.ts';

const maintenant = () => Math.floor(Date.now() / 1000);

/** Routes /payments (docs/04 § Paiements) : gemmes en euros par Stripe ; fermées sans `paiements`. */
export const routesPaiements: FastifyPluginAsyncZod<{
  paiements?: OptionsPaiements;
  adminEmails?: readonly string[];
}> = async (app, options) => {
  const paiements = creerPaiements(app.db, options.paiements, options.adminEmails);

  app.get('/', { schema: { response: { 200: paiementsEtatSchema } } }, (req) => ({
    enabled: paiements.ouvertPour(req.joueur?.id),
  }));

  app.post(
    '/checkout',
    { schema: { body: commandeGemmesCorpsSchema, response: { 200: commandeGemmesReponseSchema } } },
    (req) =>
      paiements.commander(exigerJoueur(req), req.body.pack, maintenant(), (err) =>
        req.log.error({ err }, 'page de paiement Stripe non créée'),
      ),
  );

  // Le webhook lit le corps brut : la signature porte sur les octets reçus, pas sur le JSON relu.
  app.register(async (webhook) => {
    webhook.removeAllContentTypeParsers();
    webhook.addContentTypeParser('*', { parseAs: 'string' }, (_req, corps, fini) => fini(null, corps));
    webhook.post('/stripe/webhook', (req) => {
      const signature = req.headers['stripe-signature'];
      paiements.recevoir(String(req.body ?? ''), typeof signature === 'string' ? signature : undefined, maintenant());
      return { received: true };
    });
  });
};
