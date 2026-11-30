-- =====================================================================
-- France Tycoon — migration 023 : tutoriel des nouveautés et annonce des communautés de communes (30/11/2026)
-- Tutoriel : 3 étapes de plus (saisons, communautés, regrouper), docs/05 § 5.7 et § 5.14.
-- Joueurs qui ont fini ou passé le tutoriel : les 10 anciennes étapes comptent comme faites (sans récompense)
-- et le tutoriel reprend aux 3 nouvelles, sur les vrais boutons. « Passer » reste possible.
-- La roadmap ne bouge pas : « intercommunalité » (clans entre joueurs) viendra plus tard.
-- =====================================================================

INSERT INTO tutorials (step_key, position, title, body, ui_anchor, completion_event, validated_by, reward_cash, reward_gems) VALUES
  ('saisons',     11, 'Les saisons',
   'Une saison par semaine, changement le lundi : littoral +50 % l''été, montagne +50 % l''hiver, rural +20 % au printemps et à l''automne. Gare à la canicule et à la vague de froid ! La saison du moment est dans « Quêtes ».',
   'saison', 'seasons_read', 'client', 0, 0),
  ('communautes', 12, 'Communautés de communes',
   'Nouveau ! 4 de tes communes qui se touchent peuvent former une communauté : elles prennent 2 places au lieu de 4. Ouvre « Communes » pour voir.',
   'communes-button', 'communities_opened', 'client', 0, 0),
  ('regrouper',   13, 'Regroupe tes voisines',
   'Touche « Regrouper 4 communes voisines » et coche-les : le bouton s''allume quand elles se touchent. Pas encore 4 voisines ? Achète autour de tes communes, puis reviens ici.',
   'regroup-button', 'regroup_opened', 'client', 0, 0);

INSERT OR IGNORE INTO user_tutorial_steps (user_id, tutorial_id, completed_at)
SELECT u.id, t.id, unixepoch()
FROM users AS u JOIN tutorials AS t ON t.position <= 10
WHERE u.status <> 'deleted' AND (u.tutorial_completed_at IS NOT NULL OR u.tutorial_skipped = 1);

UPDATE users SET tutorial_completed_at = NULL, tutorial_skipped = 0
WHERE status <> 'deleted' AND (tutorial_completed_at IS NOT NULL OR tutorial_skipped = 1);

INSERT INTO notifications (user_id, kind, payload, created_at)
SELECT id, 'announcement', json_object('message',
  'Nouveau : les communautés de communes ! Regroupe 4 de tes communes qui se touchent : '
  || 'elles prennent 2 places au lieu de 4, tu peux donc acheter 2 communes de plus. '
  || 'Le tutoriel te montre où toucher. Si une commune du groupe change de main, la communauté est dissoute.'),
  unixepoch()
FROM users WHERE status <> 'deleted';
