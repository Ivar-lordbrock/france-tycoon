-- =====================================================================
-- France Tycoon — migration 024 : fêtes locales (30/11/2026)
-- Boutique (docs/05 § 5.8) : un joueur paie des gemmes pour organiser une fête dans une de ses communes ;
-- le revenu de la commune monte de `income_pct` % de `starts_at` à `ends_at`, pour lui seulement.
-- =====================================================================

CREATE TABLE territory_festivals (
  id            INTEGER PRIMARY KEY,
  territory_id  INTEGER NOT NULL REFERENCES territories (id) ON DELETE CASCADE,
  user_id       INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  income_pct    INTEGER NOT NULL CHECK (income_pct > 0),
  starts_at     INTEGER NOT NULL,
  ends_at       INTEGER NOT NULL CHECK (ends_at > starts_at),
  gems_paid     INTEGER NOT NULL CHECK (gems_paid >= 0)
) STRICT;
CREATE INDEX idx_territory_festivals_user ON territory_festivals (user_id, ends_at);
CREATE INDEX idx_territory_festivals_territory ON territory_festivals (territory_id, ends_at);
