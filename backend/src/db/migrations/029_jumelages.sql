-- =====================================================================
-- France Tycoon — migration 029 : jumelages entre communes (30/11/2026)
-- Un joueur propose de jumeler une de ses communes (territory_a) avec celle d'un autre joueur (territory_b),
-- qui accepte ou refuse (docs/05 § 5.15). Actif, le jumelage donne +income_pct % de revenu aux deux communes,
-- de accepted_at à ended_at, quel que soit leur propriétaire : il tient à la commune.
-- Une commune qui change de propriétaire (achat, vente, OPA, inactivité, admin) annule ses propositions
-- en attente ; si elle a un jumelage actif, son nouveau propriétaire reçoit un message : il le garde ou le rompt.
-- =====================================================================

CREATE TABLE territory_twinnings (
  id            INTEGER PRIMARY KEY,
  territory_a   INTEGER NOT NULL REFERENCES territories (id) ON DELETE CASCADE,
  territory_b   INTEGER NOT NULL REFERENCES territories (id) ON DELETE CASCADE,
  proposed_by   INTEGER REFERENCES users (id) ON DELETE SET NULL,
  status        TEXT    NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'active', 'ended')),
  income_pct    INTEGER NOT NULL CHECK (income_pct > 0),
  created_at    INTEGER NOT NULL,
  accepted_at   INTEGER,
  ended_at      INTEGER,
  CHECK (territory_a <> territory_b),
  CHECK (status <> 'active' OR (accepted_at IS NOT NULL AND ended_at IS NULL)),
  CHECK (status <> 'ended' OR ended_at IS NOT NULL)
) STRICT;

CREATE INDEX idx_twinnings_a ON territory_twinnings (territory_a, status);
CREATE INDEX idx_twinnings_b ON territory_twinnings (territory_b, status);

CREATE TRIGGER trg_jumelage_nouveau_proprietaire AFTER UPDATE OF owner_id ON territories
WHEN NEW.owner_id IS NOT OLD.owner_id
BEGIN
  UPDATE territory_twinnings SET status = 'ended', ended_at = unixepoch()
  WHERE status = 'proposed' AND NEW.id IN (territory_a, territory_b);
  INSERT INTO notifications (user_id, kind, payload, created_at)
  SELECT NEW.owner_id, 'twinning',
    json_object('event', 'inherited', 'insee', NEW.insee_code, 'name', NEW.name,
      'otherInsee', o.insee_code, 'otherName', o.name, 'pseudo', u.pseudo),
    unixepoch()
  FROM territory_twinnings AS j
  JOIN territories AS o ON o.id = CASE WHEN j.territory_a = NEW.id THEN j.territory_b ELSE j.territory_a END
  LEFT JOIN users AS u ON u.id = o.owner_id
  WHERE NEW.owner_id IS NOT NULL AND j.status = 'active' AND NEW.id IN (j.territory_a, j.territory_b);
END;

-- Feuille de route : le jumelage est sorti.
UPDATE roadmap_features SET status = 'released', updated_at = unixepoch() WHERE code = 'jumelage';
