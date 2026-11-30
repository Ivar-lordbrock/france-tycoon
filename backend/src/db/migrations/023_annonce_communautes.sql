-- =====================================================================
-- France Tycoon — migration 023 : annonce des communautés de communes (30/11/2026)
-- Un message « announcement » pour chaque joueur (sauf comptes supprimés), docs/05 § 5.14.
-- La roadmap ne bouge pas : « intercommunalité » (clans entre joueurs) viendra plus tard.
-- =====================================================================

INSERT INTO notifications (user_id, kind, payload, created_at)
SELECT id, 'announcement', json_object('message',
  'Nouveau : les communautés de communes ! Regroupe 4 de tes communes qui se touchent : '
  || 'elles prennent 2 places au lieu de 4, tu peux donc acheter 2 communes de plus. '
  || 'Va dans « Mes communes », touche « Regrouper 4 communes voisines » et coche-les. '
  || 'Si une commune du groupe change de main, la communauté est dissoute.'),
  unixepoch()
FROM users WHERE status <> 'deleted';
