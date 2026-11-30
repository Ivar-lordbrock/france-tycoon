import { jumelageParamsSchema, jumelageReponseSchema, proposerJumelageCorpsSchema } from '@france-tycoon/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { exigerJoueur } from '../auth/requete.ts';
import { creerJumelages } from './jumelages.ts';

const maintenant = () => Math.floor(Date.now() / 1000);

/** Routes /twinnings (🔒) : proposer, accepter, refuser / annuler / rompre un jumelage (docs/05, 5.15). */
export const routesJumelages: FastifyPluginAsyncZod = async (app) => {
  const jumelages = creerJumelages(app.db);

  app.post(
    '/',
    { schema: { body: proposerJumelageCorpsSchema, response: { 201: jumelageReponseSchema } } },
    async (req, reply) => {
      const reponse = jumelages.proposer(exigerJoueur(req), req.body.from, req.body.to, maintenant());
      return reply.code(201).send(reponse);
    },
  );

  app.post(
    '/:id/accept',
    { schema: { params: jumelageParamsSchema, response: { 200: jumelageReponseSchema } } },
    (req) => jumelages.accepter(exigerJoueur(req), req.params.id, maintenant()),
  );

  app.delete('/:id', { schema: { params: jumelageParamsSchema } }, async (req, reply) => {
    jumelages.terminer(exigerJoueur(req), req.params.id, maintenant());
    await reply.code(204).send();
  });
};
