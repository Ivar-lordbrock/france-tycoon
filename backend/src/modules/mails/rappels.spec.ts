import { describe, expect, it } from 'vitest';
import { construireApp } from '../../app.ts';
import type { Base } from '../../db/connexion.ts';
import { baseDeTest } from '../../outils-test/base.ts';
import { insererCommunes } from '../../outils-test/communes.ts';
import { jetonDesinscription, type Mail } from './envoi.ts';
import { creerRappelsMail } from './rappels.ts';

const JOUR = 86_400;
const MAINTENANT = 1_800_000_000;
const SECRET = 'secret-de-test';

function preparerBase() {
  const db = baseDeTest();
  insererCommunes(db, [
    { insee: '19031', nom: 'Brive-la-Gaillarde', population: 46_000 },
    { insee: '19272', nom: 'Tulle', population: 14_000 },
  ]);
  const joueur = (pseudo: string, absentDepuis: number) =>
    db
      .prepare<[string, string, string, number], number>(
        'INSERT INTO users (google_id, email, pseudo, last_active_at) VALUES (?, ?, ?, ?) RETURNING id',
      )
      .pluck()
      .get(`g-${pseudo}`, `${pseudo}@exemple.fr`, pseudo, MAINTENANT - absentDepuis) as number;
  return { db, joueur };
}

const donner = (db: Base, insee: string, id: number) =>
  db.prepare('UPDATE territories SET owner_id = ? WHERE insee_code = ?').run(id, insee);

function rappels(db: Base) {
  const envoyes: Mail[] = [];
  const r = creerRappelsMail(db, {
    envoyer: async (mail) => {
      envoyes.push(mail);
    },
    origine: 'https://kadastr.fr',
    secret: SECRET,
  });
  return { ...r, envoyes };
}

describe('mails de rappel', () => {
  it('J+7 : un mail aux absents qui ont une commune, une seule fois', async () => {
    const { db, joueur } = preparerBase();
    const absent = joueur('Absent', 8 * JOUR);
    joueur('Vide', 8 * JOUR); // sans commune
    const present = joueur('Present', JOUR);
    joueur('Ancien', 12 * JOUR); // déjà au-delà de J+11
    donner(db, '19031', absent);
    donner(db, '19272', present);
    const r = rappels(db);

    const { prepares, envois } = r.lancer(MAINTENANT);
    await envois;

    expect(prepares).toBe(1);
    expect(r.envoyes[0]?.to).toBe('Absent@exemple.fr');
    expect(r.envoyes[0]?.subject).toBe('Les habitants de Brive-la-Gaillarde ont besoin de toi');
    expect(r.envoyes[0]?.stopUrl).toBe(
      `https://kadastr.fr/api/v1/mails/stop?u=${absent}&t=${jetonDesinscription(SECRET, absent)}`,
    );
    expect(db.prepare('SELECT status FROM email_log').pluck().all()).toEqual(['sent']);
    expect(r.preparer(MAINTENANT + 300)).toHaveLength(0); // déjà envoyé pour cette absence
  });

  it('J+11 et OPA : la notification part par mail ; pas d’OPA à un joueur venu dans l’heure', () => {
    const { db, joueur } = preparerBase();
    const absent = joueur('Absent', 11 * JOUR);
    const actif = joueur('Actif', 600);
    donner(db, '19031', absent);
    donner(db, '19272', actif);
    const notifier = db.prepare('INSERT INTO notifications (user_id, kind, payload, created_at) VALUES (?, ?, ?, ?)');
    notifier.run(absent, 'inactivity_warning', JSON.stringify({ releaseAt: MAINTENANT + 3 * JOUR }), MAINTENANT);
    const contenuOpa = JSON.stringify({
      takeoverId: 1,
      territoryInsee: '19031',
      territoryName: 'Brive-la-Gaillarde',
      attackerPseudo: 'Pirate<b>',
      offerAmount: 50_000,
      defenseCost: 12_000,
      expiresAt: MAINTENANT + JOUR,
    });
    notifier.run(absent, 'takeover_received', contenuOpa, MAINTENANT);
    notifier.run(actif, 'takeover_received', contenuOpa, MAINTENANT);
    // Trop vieille (plus de 24 h) : jamais envoyée.
    notifier.run(absent, 'takeover_received', contenuOpa, MAINTENANT - 2 * JOUR);

    const mails = rappels(db)
      .preparer(MAINTENANT)
      .map((x) => x.mail);

    expect(mails.map((m) => m.subject)).toEqual([
      'Plus que 3 jours pour garder ta commune',
      'OPA sur Brive-la-Gaillarde !',
    ]);
    expect(mails[1]?.text).toMatch(/Pirate<b> lance une OPA de 50\s000 ₮/);
    expect(mails[1]?.html).toContain('Pirate&lt;b&gt;'); // pseudo échappé dans le HTML
  });

  it('un joueur désinscrit ne reçoit rien ; un envoi raté est noté', async () => {
    const { db, joueur } = preparerBase();
    const stop = joueur('Stop', 8 * JOUR);
    const rate = joueur('Rate', 8 * JOUR);
    donner(db, '19031', stop);
    donner(db, '19272', rate);
    db.prepare('UPDATE users SET email_opt_out = 1 WHERE id = ?').run(stop);
    const erreurs: unknown[] = [];
    const r = creerRappelsMail(db, {
      envoyer: async () => {
        throw new Error('Brevo en panne');
      },
      origine: 'https://kadastr.fr',
      secret: SECRET,
      surErreur: (e) => erreurs.push(e),
    });

    await r.lancer(MAINTENANT).envois;

    expect(db.prepare('SELECT user_id, status FROM email_log').all()).toEqual([{ user_id: rate, status: 'error' }]);
    expect(erreurs).toHaveLength(1);
  });
});

describe('/api/v1/mails/stop', () => {
  it('GET montre un bouton, POST désinscrit ; un jeton faux est refusé', async () => {
    const { db, joueur } = preparerBase();
    const id = joueur('Alice', 0);
    const app = construireApp({ db, secretMails: SECRET });
    const url = `/api/v1/mails/stop?u=${id}&t=${jetonDesinscription(SECRET, id)}`;
    const optOut = () => db.prepare('SELECT email_opt_out FROM users WHERE id = ?').pluck().get(id);

    const page = await app.inject({ method: 'GET', url });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Ne plus recevoir ces mails');
    expect(optOut()).toBe(0);

    const faux = await app.inject({ method: 'POST', url: `/api/v1/mails/stop?u=${id}&t=faux` });
    expect(faux.statusCode).toBe(400);
    expect(optOut()).toBe(0);

    const clic = await app.inject({
      method: 'POST',
      url,
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: 'List-Unsubscribe=One-Click',
    });
    expect(clic.statusCode).toBe(200);
    expect(optOut()).toBe(1);
  });
});
