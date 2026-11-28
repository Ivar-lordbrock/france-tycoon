import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { jetonValide } from './envoi.ts';

export interface OptionsMails {
  /** Secret qui signe les liens de désinscription ; vide = liens refusés (aucun mail ne part alors). */
  secret: string;
}

const requete = z.object({ u: z.coerce.number().int().positive(), t: z.string().max(64) });

const page = (titre: string, contenu: string) => `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${titre} · Kadastr</title></head>
<body style="margin:0;background:#16181c;color:#e8e6e1;font-family:Arial,sans-serif;padding:24px">
<div style="max-width:480px;margin:40px auto;background:#202328;border-radius:16px;padding:28px">
<p style="margin:0 0 16px;font-size:22px;font-weight:bold;color:#f5c542">Kadastr</p>${contenu}</div></body></html>`;

/**
 * Désinscription des mails de rappel (`/api/v1/mails/stop?u=…&t=…`, lien signé, sans connexion).
 * GET montre un bouton (un robot qui ouvre le lien ne désinscrit personne) ; POST désinscrit,
 * y compris en un clic depuis la messagerie (List-Unsubscribe-Post).
 */
export const routesMails: FastifyPluginAsyncZod<OptionsMails> = async (app, { secret }) => {
  // Formulaire du GET et désinscription en un clic : corps « application/x-www-form-urlencoded », ignoré.
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, _corps, fini) =>
    fini(null, {}),
  );
  const desinscrire = (id: number) =>
    app.db.prepare<[number]>('UPDATE users SET email_opt_out = 1 WHERE id = ?').run(id);
  const valide = (u: number, t: string) => secret !== '' && jetonValide(secret, u, t);
  const refus = page(
    'Lien invalide',
    '<p>Ce lien n’est pas valide. Écris-nous depuis le jeu (« Signaler un bug »).</p>',
  );

  app.get('/stop', { schema: { querystring: requete } }, (req, reply) => {
    const { u, t } = req.query;
    reply.type('text/html; charset=utf-8');
    if (!valide(u, t)) return reply.code(400).send(refus);
    const action = `?u=${u}&t=${encodeURIComponent(t)}`;
    return reply.send(
      page(
        'Mails de rappel',
        `<p style="margin:0 0 18px">Tu ne veux plus recevoir les mails de rappel de Kadastr (absence, OPA) ?</p>
<form method="post" action="${action}"><button type="submit" style="background:#f5c542;color:#16181c;border:0;padding:12px 20px;border-radius:999px;font-weight:bold;cursor:pointer">Ne plus recevoir ces mails</button></form>`,
      ),
    );
  });

  app.post('/stop', { schema: { querystring: requete } }, (req, reply) => {
    const { u, t } = req.query;
    reply.type('text/html; charset=utf-8');
    if (!valide(u, t)) return reply.code(400).send(refus);
    desinscrire(u);
    return reply.send(page('C’est noté', '<p>C’est noté : tu ne recevras plus de mails de rappel.</p>'));
  });
};
