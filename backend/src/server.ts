// Point d'entrée : `npm run dev` (rechargement à chaud) ou `npm start -w backend`.
import { construireApp } from './app.ts';
import { chargerFichierEnv, lireConfig } from './config.ts';
import { fermerBase, ouvrirBase } from './db/connexion.ts';
import { appliquerMigrations } from './db/migrations.ts';
import { creerTaches, demarrerTaches } from './jobs/taches.ts';
import { creerEnvoyeurBrevo } from './modules/mails/envoi.ts';
import { creerSessionsStripe, estCleDeTest } from './modules/paiements/stripe.ts';

chargerFichierEnv();
const config = lireConfig();

const logger =
  config.NODE_ENV === 'production'
    ? { level: config.LOG_LEVEL }
    : {
        level: config.LOG_LEVEL,
        transport: { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } },
      };

const db = ouvrirBase(config.cheminBase);
const enProduction = config.NODE_ENV === 'production';
// Gemmes en euros : seulement avec les deux clés Stripe (docs/10-admin.md § Paiements).
const paiements =
  config.STRIPE_SECRET_KEY && config.STRIPE_WEBHOOK_SECRET
    ? {
        creerSession: creerSessionsStripe(config.STRIPE_SECRET_KEY),
        secretWebhook: config.STRIPE_WEBHOOK_SECRET,
        origine: config.APP_ORIGIN.replace(/\/$/, ''),
        essai: estCleDeTest(config.STRIPE_SECRET_KEY),
      }
    : undefined;
const app = construireApp({
  db,
  logger,
  auth: {
    googleClientId: config.GOOGLE_CLIENT_ID || null,
    // Double garde : lireConfig refuse déjà AUTH_DEV en production.
    devLogin: config.AUTH_DEV && !enProduction,
    cookieSecure: enProduction,
    ipSalt: config.IP_SALT,
  },
  securite: { origine: config.APP_ORIGIN },
  adminEmails: config.ADMIN_EMAILS,
  secretMails: config.IP_SALT,
  paiements,
});
if (!paiements) app.log.warn('STRIPE_SECRET_KEY ou STRIPE_WEBHOOK_SECRET vide : gemmes en euros fermées');
if (paiements?.essai) app.log.warn('clé Stripe de test : gemmes en euros réservées aux admins');
if (config.ADMIN_EMAILS.length === 0) app.log.warn('ADMIN_EMAILS vide : aucun admin d’office pour /admin');
if (config.AUTH_DEV && !enProduction) {
  app.log.warn('connexion de développement active (AUTH_DEV=true) : pour tester en local, jamais en production');
}
if (!config.GOOGLE_CLIENT_ID) app.log.warn('GOOGLE_CLIENT_ID vide : connexion Google désactivée');

const { appliquees } = appliquerMigrations(db);
if (appliquees.length > 0) app.log.info({ appliquees }, 'migrations appliquées');

// Tâches planifiées (OPA échues…) : arrêtées avant la fermeture de la base.
// Mails de rappel : seulement avec une clé Brevo et un secret pour signer les liens de désinscription.
const mails =
  config.BREVO_API_KEY && config.IP_SALT
    ? {
        envoyer: creerEnvoyeurBrevo(config.BREVO_API_KEY, config.MAIL_FROM),
        origine: config.APP_ORIGIN.replace(/\/$/, ''),
        secret: config.IP_SALT,
        surErreur: (err: unknown) => app.log.error({ err }, 'mail de rappel non envoyé'),
      }
    : undefined;
if (!mails) app.log.warn('BREVO_API_KEY ou IP_SALT vide : aucun mail de rappel');
const arreterTaches = demarrerTaches(db, app.log, creerTaches(db, mails));
app.addHook('onClose', async () => {
  arreterTaches();
  fermerBase(db);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    app.log.info({ signal }, 'arrêt du serveur');
    app.close().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  });
}

try {
  await app.listen({ host: config.HOST, port: config.PORT });
} catch (erreur) {
  app.log.fatal({ err: erreur }, 'démarrage impossible');
  fermerBase(db);
  process.exit(1);
}
