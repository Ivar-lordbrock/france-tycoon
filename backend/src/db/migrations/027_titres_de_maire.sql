-- =====================================================================
-- France Tycoon — migration 027 : titres de maire dans la boutique (30/11/2026)
-- Un titre s'affiche à côté du pseudo, au classement et sur le profil public (docs/05 § 5.8). Purement décoratif.
-- `shop_items.kind` n'acceptait pas 'title' (CHECK de 001) : SQLite ne sait pas changer un CHECK, on refait la
-- table. Clés étrangères actives pendant les migrations : on vide user_items (seule table qui pointe vers
-- shop_items), on refait shop_items avec les mêmes id, puis on remet user_items à l'identique (mêmes id,
-- donc wallet_transactions.ref_id reste juste).
-- =====================================================================

CREATE TABLE shop_items_v2 (
  id                 INTEGER PRIMARY KEY,
  sku                TEXT    NOT NULL UNIQUE,
  name               TEXT    NOT NULL,
  kind               TEXT    NOT NULL CHECK (kind IN ('marker_skin', 'build_queue_slot', 'income_boost', 'territory_slot', 'title')),
  price_gems         INTEGER CHECK (price_gems IS NULL OR price_gems > 0),
  price_cash         INTEGER CHECK (price_cash IS NULL OR price_cash > 0),
  effect             TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(effect)), -- ex. {"skin":"tour_eiffel"}, {"title":"…"}
  duration_seconds   INTEGER,
  max_per_user       INTEGER,
  is_active          INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0, 1)),
  CHECK (price_gems IS NOT NULL OR price_cash IS NOT NULL)
) STRICT;

INSERT INTO shop_items_v2 SELECT * FROM shop_items;

CREATE TEMP TABLE user_items_copie AS SELECT * FROM user_items;
DELETE FROM user_items;
DROP TABLE shop_items;
ALTER TABLE shop_items_v2 RENAME TO shop_items;
INSERT INTO user_items (id, user_id, shop_item_id, acquired_at, expires_at, is_equipped, source)
SELECT id, user_id, shop_item_id, acquired_at, expires_at, is_equipped, source FROM user_items_copie;
DROP TABLE user_items_copie;

INSERT INTO shop_items (sku, name, kind, price_gems, price_cash, effect, duration_seconds, max_per_user, is_active) VALUES
  ('titre_maire_batisseur',   'Titre « Maire bâtisseur »',           'title', 20, NULL, '{"title":"Maire bâtisseur"}',           NULL, 1, 1),
  ('titre_roi_du_terroir',    'Titre « Roi du terroir »',            'title', 30, NULL, '{"title":"Roi du terroir"}',            NULL, 1, 1),
  ('titre_seigneur_ronds_points', 'Titre « Seigneur des ronds-points »', 'title', 40, NULL, '{"title":"Seigneur des ronds-points"}', NULL, 1, 1);
