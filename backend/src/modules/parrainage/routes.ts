import { choisirParrainCorpsSchema, parrainageReponseSchema } from '@france-tycoon/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { exigerJoueur } from '../auth/requete.ts';
import { creerParrainage } from './parrainage.ts';

const maintenant = () => Math.floor(Date.now() / 1000);

/** Routes 🔒 /me/referral (docs/05 § 5.16) : mon parrainage, choisir mon parrain. */
export const routesParrainage: FastifyPluginAsyncZod = async (app) => {
  const parrainage = creerParrainage(app.db);

  app.get('/', { schema: { response: { 200: parrainageReponseSchema } } }, (req) => parrainage.etat(exigerJoueur(req)));

  app.post('/', { schema: { body: choisirParrainCorpsSchema, response: { 200: parrainageReponseSchema } } }, (req) =>
    parrainage.choisir(exigerJoueur(req), req.body.pseudo, maintenant()),
  );
};
