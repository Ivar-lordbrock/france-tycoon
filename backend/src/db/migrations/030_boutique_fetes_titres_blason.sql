-- =====================================================================
-- France Tycoon — migration 030 : nouveaux objets de boutique (30/11/2026)
-- 5 titres de maire de plus et un boost de revenu de 7 jours (mêmes règles : un boost à la fois, plafond +25 %).
-- Blason du joueur (docs/05 § 5.8) : `users.coat_of_arms`, en JSON (partition, deux émaux, meuble), `NULL` sans
-- blason. Payé une fois (BLASON_PRIX_GEMMES), modifiable ensuite. Les nouvelles fêtes (grande fête, marché de
-- Noël, fête intercommunale) n'ont pas besoin de table : elles vont dans `territory_festivals` (024).
-- =====================================================================

INSERT INTO shop_items (sku, name, kind, price_gems, price_cash, effect, duration_seconds, max_per_user, is_active) VALUES
  ('titre_baron_du_bocage',      'Titre « Baron du bocage »',          'title', 20, NULL, '{"title":"Baron du bocage"}',          NULL, 1, 1),
  ('titre_duc_departementales',  'Titre « Duc des départementales »',  'title', 30, NULL, '{"title":"Duc des départementales"}',  NULL, 1, 1),
  ('titre_marquis_du_marche',    'Titre « Marquis du marché »',        'title', 30, NULL, '{"title":"Marquis du marché"}',        NULL, 1, 1),
  ('titre_prefet_de_coeur',      'Titre « Préfet de cœur »',           'title', 40, NULL, '{"title":"Préfet de cœur"}',           NULL, 1, 1),
  ('titre_chatelain_rocades',    'Titre « Châtelain des rocades »',    'title', 40, NULL, '{"title":"Châtelain des rocades"}',    NULL, 1, 1),
  ('boost_revenu_10_7j',         'Boost revenus +10 % (7 jours)',      'income_boost', 150, NULL, '{"income_pct":10}',          604800, NULL, 1);

ALTER TABLE users ADD COLUMN coat_of_arms TEXT CHECK (coat_of_arms IS NULL OR json_valid(coat_of_arms));
