-- =====================================================================
-- France Tycoon — migration 019 : mails de rappel (28/11/2026)
-- Trois mails (module mails) : absent depuis 7 jours, avertissement J+11 (rachat à J+14), OPA reçue.
-- email_log : un mail au plus par joueur, type et « ref » (début de l'absence ou id de la notification).
-- users.email_opt_out : le joueur a cliqué « ne plus recevoir ces mails » (RGPD).
-- =====================================================================

ALTER TABLE users ADD COLUMN email_opt_out INTEGER NOT NULL DEFAULT 0 CHECK (email_opt_out IN (0, 1));

CREATE TABLE email_log (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind        TEXT    NOT NULL CHECK (kind IN ('inactive_7d', 'inactivity_warning', 'takeover_received')),
  ref         INTEGER NOT NULL,
  status      TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'error')),
  created_at  INTEGER NOT NULL,
  UNIQUE (user_id, kind, ref)
) STRICT;
