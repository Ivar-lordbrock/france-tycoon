-- =====================================================================
-- France Tycoon — migration 026 : boutique ouverte sans annonce, pour l'instant (30/11/2026)
-- La 025 annonçait l'ouverture à tous ; l'utilisateur veut l'ouvrir sans le dire. 025 et 026 passent en ligne
-- ensemble, au démarrage, avant que le serveur réponde : personne ne voit l'annonce. Le tuto « La boutique »
-- et la feuille de route restent. Pour annoncer plus tard : une notification « announcement » (comme en 023).
-- =====================================================================

DELETE FROM notifications
WHERE kind = 'announcement' AND json_extract(payload, '$.message') LIKE 'Nouveau : la boutique est ouverte%';
