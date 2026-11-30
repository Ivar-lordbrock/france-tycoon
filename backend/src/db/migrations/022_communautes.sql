-- =====================================================================
-- France Tycoon — migration 022 : communautés de communes (30/11/2026)
-- 4 communes d'un joueur qui se touchent (territory_neighbors, 021), regroupées : elles prennent 2 places
-- au lieu de 4 (docs/05 § 5.14). Une commune qui change de propriétaire (OPA, vente, inactivité,
-- suppression de compte, admin) dissout sa communauté : le déclencheur s'en charge partout, avec un message.
-- =====================================================================

CREATE TABLE communities (
  id          INTEGER PRIMARY KEY,
  owner_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name        TEXT    NOT NULL,
  created_at  INTEGER NOT NULL
) STRICT;
CREATE INDEX idx_communities_owner ON communities (owner_id);

ALTER TABLE territories ADD COLUMN community_id INTEGER REFERENCES communities (id) ON DELETE SET NULL;
CREATE INDEX idx_territories_community ON territories (community_id) WHERE community_id IS NOT NULL;

CREATE TRIGGER trg_communaute_dissoute AFTER UPDATE OF owner_id ON territories
WHEN OLD.community_id IS NOT NULL AND NEW.owner_id IS NOT OLD.owner_id
BEGIN
  INSERT INTO notifications (user_id, kind, payload, created_at)
  SELECT owner_id, 'community_dissolved', json_object('name', name, 'territoryName', NEW.name), unixepoch()
  FROM communities WHERE id = OLD.community_id;
  DELETE FROM communities WHERE id = OLD.community_id;
END;
