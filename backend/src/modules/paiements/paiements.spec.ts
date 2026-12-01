import { createHmac } from 'node:crypto';
import { moiReponseSchema } from '@france-tycoon/shared';
import { describe, expect, it } from 'vitest';
import { construireApp } from '../../app.ts';
import { baseDeTest, connecter } from '../../outils-test/base.ts';
import {
  creerSessionsStripe,
  type DemandeSession,
  estCleDeTest,
  signatureStripeValide,
  VERSION_API_STRIPE,
} from './stripe.ts';

const SECRET = 'whsec_essai';
const maintenant = () => Math.floor(Date.now() / 1000);
const signer = (corps: string, t = maintenant(), secret = SECRET) =>
  `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${corps}`).digest('hex')}`;

async function partie({ ouverte = true, panne = false, essai = false } = {}) {
  const db = baseDeTest();
  const demandes: DemandeSession[] = [];
  const creerSession = async (d: DemandeSession) => {
    if (panne) throw new Error('Stripe en panne');
    demandes.push(d);
    return { id: `cs_test_${d.commandeId}`, url: `https://checkout.stripe.com/c/pay/cs_test_${d.commandeId}` };
  };
  const paiements = ouverte ? { creerSession, secretWebhook: SECRET, origine: 'https://kadastr.fr', essai } : undefined;
  const app = construireApp({ db, auth: { devLogin: true }, paiements, adminEmails: ['chef@dev.invalid'] });
  const alice = await connecter(app, 'Alice');
  const commander = (payload: object) =>
    app.inject({ method: 'POST', url: '/api/v1/payments/checkout', headers: { cookie: alice.cookie }, payload });
  const webhook = (type: string, objet: object, signature?: string) => {
    const corps = JSON.stringify({ id: 'evt_1', type, data: { object: objet } });
    return app.inject({
      method: 'POST',
      url: '/api/v1/payments/stripe/webhook',
      headers: { 'content-type': 'application/json; charset=utf-8', 'stripe-signature': signature ?? signer(corps) },
      payload: corps,
    });
  };
  const gemmes = async () =>
    moiReponseSchema.parse(
      (await app.inject({ method: 'GET', url: '/api/v1/me', headers: { cookie: alice.cookie } })).json(),
    ).wallet.gems;
  const commande = () =>
    db.prepare('SELECT status, provider_ref, amount_eur_cents, gems_granted FROM payment_orders').get();
  return { app, alice, demandes, commander, webhook, gemmes, commande };
}

describe('gemmes en euros (Stripe)', () => {
  it('fermé sans clés Stripe : rien ne se vend', async () => {
    const { app, commander, webhook } = await partie({ ouverte: false });
    expect((await app.inject({ method: 'GET', url: '/api/v1/payments' })).json()).toEqual({ enabled: false });
    expect((await commander({ pack: 'gemmes_100', waiver: true })).json().error.code).toBe('FEATURE_DISABLED');
    expect((await webhook('checkout.session.completed', { id: 'cs_x' })).statusCode).toBe(503);
  });

  it('commande, page Stripe, webhook signé : les gemmes arrivent une seule fois', async () => {
    const { app, demandes, commander, webhook, gemmes, commande } = await partie();
    expect((await app.inject({ method: 'GET', url: '/api/v1/payments' })).json()).toEqual({ enabled: true });
    const avant = await gemmes();

    expect((await commander({ pack: 'gemmes_275' })).statusCode).toBe(400); // case de rétractation non cochée
    expect((await commander({ pack: 'gemmes_9999', waiver: true })).statusCode).toBe(400);
    const reponse = await commander({ pack: 'gemmes_275', waiver: true });
    expect(reponse.json()).toEqual({ url: 'https://checkout.stripe.com/c/pay/cs_test_1' });
    expect(demandes).toEqual([
      { commandeId: 1, centimes: 499, libelle: '275 gemmes Kadastr', origine: 'https://kadastr.fr' },
    ]);
    expect(commande()).toEqual({
      status: 'created',
      provider_ref: 'cs_test_1',
      amount_eur_cents: 499,
      gems_granted: 275,
    });

    const paye = { id: 'cs_test_1', payment_status: 'paid', amount_total: 499 };
    expect((await webhook('checkout.session.completed', paye, 't=1,v1=00')).statusCode).toBe(400);
    expect((await webhook('checkout.session.completed', paye, signer('autre corps'))).statusCode).toBe(400);
    expect(await gemmes()).toBe(avant);

    expect((await webhook('checkout.session.completed', paye)).json()).toEqual({ received: true });
    expect(await gemmes()).toBe(avant + 275);
    expect(commande()).toMatchObject({ status: 'paid' });
    await webhook('checkout.session.completed', paye); // Stripe renvoie parfois le même message
    expect(await gemmes()).toBe(avant + 275);
  });

  it('clé de test : seuls les admins voient la vente et commandent', async () => {
    const { app, alice, commander } = await partie({ essai: true });
    const chef = await connecter(app, 'Chef');
    const etat = async (cookie?: string) =>
      (await app.inject({ method: 'GET', url: '/api/v1/payments', headers: cookie ? { cookie } : {} })).json();
    expect(await etat()).toEqual({ enabled: false });
    expect(await etat(alice.cookie)).toEqual({ enabled: false });
    expect((await commander({ pack: 'gemmes_100', waiver: true })).json().error.code).toBe('FEATURE_DISABLED');
    expect(await etat(chef.cookie)).toEqual({ enabled: true });
    const achat = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/checkout',
      headers: { cookie: chef.cookie },
      payload: { pack: 'gemmes_100', waiver: true },
    });
    expect(achat.statusCode).toBe(200);
    expect(['sk_test_a', 'rk_test_a'].map(estCleDeTest)).toEqual([true, true]);
    expect(['sk_live_a', 'rk_live_a', ''].map(estCleDeTest)).toEqual([false, false, false]);
  });

  it('paiement différé, montant inattendu, page expirée, Stripe en panne', async () => {
    const { commander, webhook, gemmes, commande } = await partie();
    const avant = await gemmes();
    await commander({ pack: 'gemmes_100', waiver: true });

    await webhook('checkout.session.completed', { id: 'cs_test_1', payment_status: 'unpaid', amount_total: 199 });
    await webhook('checkout.session.async_payment_succeeded', {
      id: 'cs_test_1',
      payment_status: 'paid',
      amount_total: 1,
    });
    expect(await gemmes()).toBe(avant);
    await webhook('checkout.session.async_payment_succeeded', {
      id: 'cs_test_1',
      payment_status: 'paid',
      amount_total: 199,
    });
    expect(await gemmes()).toBe(avant + 100);

    await commander({ pack: 'gemmes_600', waiver: true });
    await webhook('checkout.session.expired', { id: 'cs_test_2' });
    await webhook('checkout.session.completed', { id: 'cs_test_2', payment_status: 'paid', amount_total: 999 });
    expect(await gemmes()).toBe(avant + 100);

    const panne = await partie({ panne: true });
    expect((await panne.commander({ pack: 'gemmes_100', waiver: true })).statusCode).toBe(502);
    expect(panne.commande()).toMatchObject({ status: 'failed', provider_ref: null });
    expect(commande()).toMatchObject({ status: 'paid' });
  });

  it('parle à Stripe en formulaire, avec la clé et une clé d’idempotence ; refuse une vieille signature', async () => {
    const appels: [string, RequestInit | undefined][] = [];
    const faux = (async (url: string, init?: RequestInit) => {
      appels.push([url, init]);
      return new Response(JSON.stringify({ id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1' }));
    }) as typeof fetch;
    const session = await creerSessionsStripe(
      'sk_test_cle',
      faux,
    )({
      commandeId: 7,
      centimes: 199,
      libelle: '100 gemmes Kadastr',
      origine: 'https://kadastr.fr',
    });
    expect(session).toEqual({ id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1' });
    const [url, init] = appels[0] ?? [];
    expect(url).toBe('https://api.stripe.com/v1/checkout/sessions');
    expect(init?.headers).toMatchObject({
      authorization: 'Bearer sk_test_cle',
      'idempotency-key': 'kadastr-commande-7',
      'stripe-version': VERSION_API_STRIPE,
    });
    const corps = new URLSearchParams(String(init?.body));
    expect(corps.get('line_items[0][price_data][unit_amount]')).toBe('199');
    expect(corps.get('line_items[0][price_data][currency]')).toBe('eur');
    expect(corps.get('metadata[order_id]')).toBe('7');
    expect(corps.get('success_url')).toBe('https://kadastr.fr/?paiement=ok');

    const t = maintenant();
    expect(signatureStripeValide('{}', signer('{}', t), SECRET, t)).toBe(true);
    expect(signatureStripeValide('{}', signer('{}', t - 600), SECRET, t)).toBe(false);
    expect(signatureStripeValide('{}', signer('{}', t, 'whsec_autre'), SECRET, t)).toBe(false);
  });
});
