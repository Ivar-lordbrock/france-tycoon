-- =====================================================================
-- France Tycoon — migration 031 : parrainage (01/12/2026)
-- Le filleul tape le pseudo de son parrain dans ses 7 premiers jours (`users.referred_by`). Quand il a
-- 3 communes, chacun reçoit 50 gemmes, une seule fois (`users.referral_rewarded_at`) ; docs/05 § 5.16.
-- Les packs de gemmes en euros (Stripe) n'ont pas besoin de table : `payment_orders` existe depuis 001.
-- =====================================================================

ALTER TABLE users ADD COLUMN referred_by INTEGER REFERENCES users (id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN referral_rewarded_at INTEGER;
CREATE INDEX idx_users_referred_by ON users (referred_by) WHERE referred_by IS NOT NULL;
