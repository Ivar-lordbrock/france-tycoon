-- =====================================================================
-- France Tycoon — migration 028 : annonce de la boutique et tuto vers son onglet (30/11/2026)
-- L'utilisateur annonce maintenant la boutique (ouverte sans annonce en 025-026) ; elle a un onglet dans la
-- barre du bas : l'étape « La boutique » du tutoriel le montre (ancre `shop-button`, posée sur l'onglet).
-- =====================================================================

UPDATE tutorials SET body =
  'Touche « Boutique », dans la barre du bas : styles pour la carte, titres de maire, boost de revenus, emplacements. Sur la fiche d''une de tes communes, une fête : +30 % de revenu pendant 24 h. Rien n''aide pour les OPA. Les gemmes se gagnent avec les quêtes du jour.'
WHERE step_key = 'boutique';

INSERT INTO notifications (user_id, kind, payload, created_at)
SELECT id, 'announcement', json_object('message',
  'Nouveau : la boutique est ouverte ! Touche « Boutique » dans la barre du bas : styles pour la carte, '
  || 'titres de maire, boost de revenus, fête locale (+30 % pendant 24 h), finir un chantier plus vite. '
  || 'Rien n''aide pour les OPA. Les gemmes se gagnent avec les quêtes du jour.'),
  unixepoch()
FROM users WHERE status <> 'deleted';
