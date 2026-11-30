-- =====================================================================
-- France Tycoon — migration 025 : ouverture de la boutique de gemmes (30/11/2026)
-- Les 6 objets du catalogue (002) passent en vente, prix inchangés ; la fête locale et la fin de chantier
-- (024) suivent : elles ne marchent que boutique ouverte. Prix et vente se changent à chaud dans /admin.
-- Tutoriel : une étape de plus (14, « La boutique »), sur le bouton des gemmes. Comme en 023, les joueurs
-- qui ont fini ou passé le tutoriel le reprennent à cette seule étape. Annonce à tous ; roadmap « gemmes » sortie.
-- =====================================================================

UPDATE shop_items SET is_active = 1;

INSERT INTO tutorials (step_key, position, title, body, ui_anchor, completion_event, validated_by, reward_cash, reward_gems) VALUES
  ('boutique', 14, 'La boutique',
   'Touche tes gemmes, en haut à droite : styles pour la carte, boost de revenus, emplacements. Sur la fiche d''une de tes communes, une fête : +30 % de revenu pendant 24 h. Rien n''aide pour les OPA. Les gemmes se gagnent avec les quêtes du jour.',
   'shop-button', 'shop_opened', 'client', 0, 0);

INSERT OR IGNORE INTO user_tutorial_steps (user_id, tutorial_id, completed_at)
SELECT u.id, t.id, unixepoch()
FROM users AS u JOIN tutorials AS t ON t.position <= 13
WHERE u.status <> 'deleted' AND (u.tutorial_completed_at IS NOT NULL OR u.tutorial_skipped = 1);

UPDATE users SET tutorial_completed_at = NULL, tutorial_skipped = 0
WHERE status <> 'deleted' AND (tutorial_completed_at IS NOT NULL OR tutorial_skipped = 1);

INSERT INTO notifications (user_id, kind, payload, created_at)
SELECT id, 'announcement', json_object('message',
  'Nouveau : la boutique est ouverte ! Touche tes gemmes en haut à droite : styles pour la carte, boost de revenus, '
  || 'fête locale (+30 % pendant 24 h), finir un chantier plus vite. Rien n''aide pour les OPA. '
  || 'Les gemmes se gagnent avec les quêtes du jour.'),
  unixepoch()
FROM users WHERE status <> 'deleted';

UPDATE roadmap_features SET status = 'released', updated_at = unixepoch() WHERE code = 'gemmes';
