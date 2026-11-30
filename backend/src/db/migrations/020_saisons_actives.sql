-- =====================================================================
-- France Tycoon — migration 020 : saisons et aléas allumés (30/11/2026)
-- Un message « announcement » pour chaque joueur (sauf comptes supprimés) : les revenus changent.
-- Page /roadmap : saisons et aléas climatiques passent « sortis ».
-- =====================================================================

INSERT INTO notifications (user_id, kind, payload, created_at)
SELECT id, 'announcement', json_object('message',
  'Les saisons sont lancées ! Une saison par semaine (changement le lundi). '
  || 'Littoral : +50 % en été, −10 % en hiver. Montagne : +50 % en hiver. Rural : +20 % au printemps et en automne. '
  || 'En été et en hiver, une canicule ou une vague de froid peut tomber pendant 48 h. '
  || 'Le profil de chaque commune est sur sa fiche ; la saison du moment est dans les quêtes.'),
  unixepoch()
FROM users WHERE status <> 'deleted';

UPDATE roadmap_features SET status = 'released', updated_at = unixepoch() WHERE code IN ('saisons', 'aleas');
