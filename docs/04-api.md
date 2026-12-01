# 4. API REST et flux de données

## 4.1 Conventions

| Sujet | Règle |
|---|---|
| Préfixe | `/api/v1` |
| Format | JSON, champs en `camelCase` côté API (`snake_case` reste dans SQL) |
| Authentification | Cookie de session `sid` (HttpOnly). 🔒 = connexion obligatoire, 🛡️ = rôle admin |
| Validation | Schémas **zod** dans `shared/src/api/` : les mêmes servent au front et au back |
| Idempotence | Les actions qui coûtent de l'argent (💰) acceptent `Idempotency-Key: <uuid>` (8 à 100 caractères : lettres, chiffres, `-`, `_`) ; rejouer la même clé renvoie le même résultat sans repayer. La clé est rangée dans `wallet_transactions.idempotency_key`, préfixée par l'action et le joueur (`wallet/idempotence.ts`) ; une clé déjà servie pour une autre commune → 400 |
| Revenus | Toute requête 🔒 qui lit ou dépense le portefeuille **encaisse d'abord** les revenus en attente (calcul différé) et termine les chantiers finis : `GET`/`PATCH /me`, `GET /me/territories`, `GET /me/construction-queue`, `GET /me/notifications`, `GET /me/quests`, `POST /me/collect`, achat, vente, bâtiments, capitale, OPA. Avant de compter les revenus, les OPA dont les 24 h sont passées sont résolues (la commune change de main à `expires_at`, chacun touche les revenus pour son temps). Moteur : `backend/src/modules/income/revenus.ts` |
| Pagination | `?cursor=...&limit=50` → `{ items, nextCursor }` |
| Erreurs | `{ "error": { "code": "INSUFFICIENT_FUNDS", "message": "Il manque 1 200 ₮", "details": {...} } }` avec un statut HTTP cohérent |
| Monnaie affichée | `₮` (« tycoon ») pour le cash ; les gemmes sont écrites en toutes lettres (« 2 gemmes ») |

### Codes d'erreur métier

| Code | HTTP | Quand |
|---|---|---|
| `UNAUTHENTICATED` | 401 | Pas de session valide |
| `FORBIDDEN` | 403 | Pas le propriétaire, pas admin ; OPA sur une commune libre ou à soi ; requête qui modifie sans en-tête `Origin` du jeu |
| `TERRITORY_NOT_FOUND` | 404 | Code INSEE inconnu (= hors France ou TAAF) |
| `TERRITORY_NOT_FREE` | 409 | Achat d'une commune déjà possédée |
| `TERRITORY_LIMIT_REACHED` | 409 | `max_territories` atteint (OPA en cours comprises) |
| `INSUFFICIENT_FUNDS` | 409 | Pas assez de cash |
| `NO_FREE_SLOT` | 409 | Plus d'emplacement de bâtiment |
| `BUILD_QUEUE_FULL` | 409 | Toutes les files de construction occupées |
| `BUILDING_REQUIREMENT` | 409 | Population trop faible, limite par territoire/joueur, niveau max |
| `SHIELD_ACTIVE` | 409 | Territoire sous bouclier |
| `CAPITAL_IMMUNE` | 409 | OPA sur une capitale, ou vente de sa capitale |
| `NEWBIE_PROTECTION` | 409 | Cible (ou attaquant) protégé 72 h / compte de moins de 7 jours |
| `TAKEOVER_ALREADY_PENDING` | 409 | OPA déjà en cours sur cette commune |
| `TAKEOVER_LIMIT` | 409 | Trop d'OPA sortantes, ou défenseur déjà visé par 2 OPA |
| `TAKEOVER_COOLDOWN` | 409 | Même attaquant → même défenseur, moins de 7 jours après un échec |
| `TAKEOVER_NOT_PENDING` | 409 | Répondre à une OPA déjà terminée (défendue, acceptée, retirée, ou 24 h passées) ; `details.status` |
| `TARGET_TOO_SMALL` | 409 | Patrimoine de la cible < 25 % du vôtre (anti-acharnement) |
| `WORKS_IN_PROGRESS` | 409 | Démolir un bâtiment pendant son chantier (l'annuler d'abord) |
| `NO_WORKS_IN_PROGRESS` | 409 | Annuler un chantier alors qu'il n'y en a pas |
| `CAPITAL_COOLDOWN` | 409 | Déplacer sa capitale moins de 7 jours après le dernier déplacement |
| `PSEUDO_TAKEN` | 409 | Pseudo déjà pris par un autre joueur (majuscules ignorées) |
| `QUEST_NOT_CLAIMABLE` | 409 | Réclamer une quête pas encore finie ou déjà réclamée ; `details.reason` (`not_completed`, `already_claimed`) |
| `REFERRAL_INVALID` | 409 | Parrain refusé : j'en ai déjà un, plus de 7 jours après l'inscription, moi-même, mon filleul, ou il a déjà 10 filleuls ([05](05-equilibrage.md) § 5.16) |
| `COMMUNITY_INVALID` | 409 | Communauté de communes refusée : pas 4 communes différentes, une déjà regroupée, ou pas un seul bloc ([05](05-equilibrage.md) § 5.14) |
| `VALIDATION_ERROR` | 400 | Corps de requête invalide |
| `RATE_LIMITED` | 429 | Trop de requêtes (300/min par joueur, 10/min sur `POST /auth/…`, 60/min sur `/events/track`) |
| `SHOP_ITEM_UNAVAILABLE` | 404 / 409 | Objet pas en vente (404), ou pas dans cette monnaie (409) |
| `SHOP_LIMIT_REACHED` | 409 | Objet déjà acheté autant de fois que permis, ou effet du même genre encore en cours (`details.activeUntil`) |
| `FEATURE_DISABLED` | 404 | Connexion Google pas configurée, sauvegarde d'une base en mémoire |
| `ACCOUNT_SUSPENDED` | 403 | Écriture d'un compte suspendu (le message donne la fin et le motif) |
| `MAINTENANCE` | 503 | Écriture d'un joueur pendant une maintenance (le message de l'équipe suit) |
| `DISK_FULL` | 507 | Sauvegarde du dashboard refusée : pas assez de place sur le disque |

## 4.2 Points d'entrée

### Authentification et profil

| Méthode | Route | | Corps → Réponse |
|---|---|---|---|
| GET | `/auth/config` | | → `{ googleClientId, devLogin }` : ce que l'écran de connexion doit afficher (l'ID client Google n'est pas un secret) |
| POST | `/auth/google` | | `{ credential }` (jeton d'identité Google) → `{ user, isNew }` + cookie. Crée le compte au premier passage : 50 000 ₮ (`signup_bonus`), bouclier 72 h |
| POST | `/auth/dev` | | `{ pseudo }` → comme `/auth/google`, sans Google. **Local seulement** : la route n'existe que si `AUTH_DEV=true`, refusé avec `NODE_ENV=production` |
| POST | `/auth/logout` | 🔒 | → 204, session supprimée |
| GET | `/me` | 🔒 | → profil, portefeuille, revenu/h (sol + bâtiments), `maxTerritories`, territoires possédés/max, `rankLevel` (rang, 0 Entrepreneur … 4 Tycoon), file de construction, notifications non lues, `finishedWorks` : chantiers finis pas encore vus (résumé au retour, 50 au plus, avec `notificationId` pour les marquer lus) ; état du tutoriel plus tard |
| PATCH | `/me` | 🔒 | `{ pseudo?, markerColor? }` (pseudo 3 à 24 caractères, couleur `#rrggbb`) → même réponse que `GET /me` ; `PSEUDO_TAKEN` si le pseudo est pris |
| POST | `/me/collect` | 🔒 | → `{ collected, cash, incomePerHour }` (encaissement explicite, utile pour le tutoriel et les quêtes) ; `collected` vaut 0 si moins d'un ₮ s'est accumulé (la fraction est gardée). Fait avancer « Trésorier » si `collected > 0`, une fois par heure au plus |
| GET | `/me/referral` | 🔒 | → `{ referrer, chooseUntil, rewarded, referees, rewardedReferees }` : mon parrain (pseudo ou `null`), jusqu'à quand je peux le choisir, mes gemmes de filleul reçues, mes filleuls (tous / ceux qui ont rapporté). Règles : [05](05-equilibrage.md) § 5.16 |
| POST | `/me/referral` | 🔒 | `{ pseudo }` → même réponse. Mon parrain, une fois, dans les 7 jours après l'inscription. Si j'ai déjà 3 communes, les 50 gemmes sont versées tout de suite ; sinon à mon 3ᵉ achat de commune (bus d'événements, raison `quest_reward`, réf. `referral`, message `gift_received` aux deux). Erreurs : `NOT_FOUND` (pseudo inconnu), `REFERRAL_INVALID` |
| DELETE | `/me` | 🔒 | → 204 + cookie effacé : supprime le compte (anonymisation RGPD, voir [03](03-base-de-donnees.md#35-exploitation)). Définitif ; l'écran demande de retaper son pseudo |

### Carte

| Méthode | Route | | Corps → Réponse |
|---|---|---|---|
| GET | `/map/zones` | | → les 12 zones : code, nom, boîte, zoom conseillé (statique, mis en cache 1 jour) |
| GET | `/map/territories?bbox=W,S,E,N&zoom=Z` | | → GeoJSON `FeatureCollection` des communes visibles : `insee`, `name`, `state` (`free`, `mine`, `rival`, `takeover`, `shield`), `ownerColor`, `ownerPseudo`, `community` (nom de la communauté de communes ou `null`), `skin` (style porté par le propriétaire, boutique, ou `null`). Contour `low` (zoom 9–10) ou `high` (≥ 11). Zoom < 9 → 400. Max 3 000 communes. En-tête `ETag` |
| GET | `/map/search?q=...` | | → 10 communes max (FTS5) : `insee`, `name`, `department`, `zone`, centre |
| GET | `/territories/:insee` | | → fiche : population, profil saisonnier `seasonProfile` (`littoral`, `montagne`, `rural` ou `null`, [05](05-equilibrage.md) § 5.12), communauté de communes `community` (`{ id, name }` ou `null`, § 5.14), fête en cours `festival` (`{ until, pct }`, seulement pour son organisateur, sinon `null`), jumelage `twinning` (`{ id, status, partner: { insee, name, pseudo }, incoming, pct, distanceKm }` ou `null` ; une proposition ne se voit que de ses propriétaires, § 5.15), équipements par catégorie, V0, valeur totale, revenu/h, emplacements, propriétaire, bâtiments, bouclier, OPA en cours, et les **actions possibles** pour le joueur connecté (`canBuy`, `buyPrice`, `buyReasons[]`, `canSell`, `sellPrice`, `sellReasons[]`, `canTakeover`, `takeoverReasons[]`). Les raisons sont des codes d'erreur : achat `UNAUTHENTICATED` (pas connecté), `TERRITORY_NOT_FREE`, `TERRITORY_LIMIT_REACHED`, `INSUFFICIENT_FUNDS` ; vente `UNAUTHENTICATED`, `FORBIDDEN` (pas à moi), `CAPITAL_IMMUNE`, `TAKEOVER_ALREADY_PENDING` (`sellPrice` seulement sur ma commune) ; OPA : `UNAUTHENTICATED`, puis les raisons du devis ci-dessous. Mêmes règles que les routes d'achat, de vente (`territories/achat-vente.ts`) et d'OPA (`takeovers/conditions.ts`). Code en minuscules accepté (`2a004`) |

### Économie : territoires et bâtiments

| Méthode | Route | | Corps → Réponse |
|---|---|---|---|
| GET | `/me/territories` | 🔒 | → `{ territories, places, max }` : mes communes (capitale d'abord, puis dans l'ordre d'achat) avec V0, valeur totale, revenu/h, bouclier, emplacements, chantiers en cours (prix payé compris), `community` (`{ id, name }` ou `null`) , `neighbors` (mes autres communes qui la touchent) et `center` (`{ lat, lng }`, aperçu de la distance d'un jumelage). `places` : places prises (2 par communauté de communes, [05](05-equilibrage.md) § 5.14) |
| POST | `/me/communities` | 🔒 | `{ insees: [4 codes] }` → 201 `{ community: { id, name, members } }` : regroupe 4 de mes communes qui se touchent. Erreurs : `TERRITORY_NOT_FOUND`, `FORBIDDEN` (pas à moi), `COMMUNITY_INVALID` (pas 4 différentes, déjà regroupée, pas un seul bloc), `VALIDATION_ERROR` |
| DELETE | `/me/communities/:id` | 🔒 | → 204 : dissout ma communauté (les communes restent). `NOT_FOUND` si elle n'est pas à moi |
| POST | `/twinnings` | 🔒 | `{ from, to }` → 201 `{ id, status: 'proposed', pct }` : propose de jumeler ma commune `from` avec la commune `to` d'un autre joueur (docs/05 § 5.15) ; `pct` selon la distance (+10 / +15 / +20 %), figé ; il reçoit le message `twinning` (`event: 'proposed'`, avec `pct`). Erreurs : `TERRITORY_NOT_FOUND`, `FORBIDDEN` (`from` pas à moi), `TWINNING_INVALID` (`to` libre ou à moi, une des deux déjà jumelée ou proposée) |
| POST | `/twinnings/:id/accept` | 🔒 | → `{ id, status: 'active', pct }` : j'accepte une proposition reçue sur ma commune ; +`pct` % de revenu pour les deux. Erreurs : `NOT_FOUND`, `TWINNING_INVALID` (rien à accepter, ou c'est moi qui ai proposé) |
| DELETE | `/twinnings/:id` | 🔒 | → 204 : refuse (reçue), annule (envoyée) ou rompt (en cours) ; l'autre propriétaire est prévenu (`event` `refused`, `cancelled` ou `ended`). `NOT_FOUND` si aucune des deux communes n'est à moi |
| POST | `/territories/:insee/buy` | 🔒💰 | → `{ territory, wallet }` : la fiche à jour + portefeuille. Prix = V0. Bouclier 12 h. Erreurs : `TERRITORY_NOT_FOUND`, `TERRITORY_NOT_FREE`, `TERRITORY_LIMIT_REACHED` (OPA sortantes comprises), `INSUFFICIENT_FUNDS` (avec `details.missing`) |
| POST | `/territories/:insee/sell` | 🔒💰 | → `{ insee, saleAmount, wallet }` : 70 % de la valeur totale, arrondi à la centaine inférieure (vente à l'État) ; V0 y est plafonné au prix payé, pour qu'un achat à prix réduit ne se revende pas avec gain. Les bâtiments sont **détruits** (chantier compris), la commune redevient libre au prix V0. Erreurs : `FORBIDDEN` (pas à moi), `CAPITAL_IMMUNE`, `TAKEOVER_ALREADY_PENDING` |
| GET | `/building-types` | | → `{ buildingTypes }` : les types actifs (`typeBatimentSchema`), siège social en dernier. Public, cache 1 h. Une entrée se passe telle quelle à `coutNiveau`, `revenuNiveau`, `dureeChantier` (balance.ts) pour les aperçus |
| POST | `/territories/:insee/buildings` | 🔒💰 | `{ typeCode }` → `{ building, wallet }` : bâtiment en chantier (niveau 0 → 1). Le tout premier chantier du joueur dure 10 s (tutoriel). Un siège social fait de la commune la capitale dès le début du chantier. Erreurs : `TERRITORY_NOT_FOUND`, `FORBIDDEN` (pas à moi), `NOT_FOUND` (type inconnu), `BUILD_QUEUE_FULL` (`details.slots`), `NO_FREE_SLOT` (`details.needed`, `details.free`), `BUILDING_REQUIREMENT` (population, une par commune, un par joueur), `INSUFFICIENT_FUNDS` |
| POST | `/buildings/:id/upgrade` | 🔒💰 | → `{ building, wallet }` : chantier niveau L → L+1 ; le bâtiment rapporte au niveau L pendant les travaux. Erreurs : `NOT_FOUND`, `FORBIDDEN`, `WORKS_IN_PROGRESS`, `BUILDING_REQUIREMENT` (niveau max), `BUILD_QUEUE_FULL`, `INSUFFICIENT_FUNDS` |
| POST | `/buildings/:id/cancel` | 🔒💰 | → `{ building, refunded, wallet }` : annule le chantier en cours, **rembourse tout son coût** ; le bâtiment reste à son niveau. Une 1re construction annulée supprime le bâtiment (`building: null`) et, pour un siège, la capitale. Erreurs : `NOT_FOUND`, `FORBIDDEN`, `NO_WORKS_IN_PROGRESS` |
| DELETE | `/buildings/:id` | 🔒 | → `{ refunded, wallet }` : démolition, rembourse 30 % de `invested_cash`. Erreurs : `NOT_FOUND`, `FORBIDDEN`, `CAPITAL_IMMUNE` (le siège social ne se démolit pas), `WORKS_IN_PROGRESS` (annuler le chantier d'abord) |
| GET | `/me/construction-queue` | 🔒 | → `{ slots, works }` : nombre de files et chantiers en cours (commune, type, niveau visé, début, fin, prix payé), le plus proche de la fin d'abord |
| POST | `/me/capital` | 🔒 | `{ insee }` → `{ capitalInsee, nextMoveAt }` : le siège social (niveau compris) part sur une autre de mes communes ; une fois tous les 7 jours (construire le siège ne compte pas). Erreurs : `TERRITORY_NOT_FOUND`, `FORBIDDEN`, `BUILDING_REQUIREMENT` (pas de siège), `VALIDATION_ERROR` (déjà la capitale), `CAPITAL_COOLDOWN` (`details.nextMoveAt`), `WORKS_IN_PROGRESS` (siège en chantier), `NO_FREE_SLOT`, `TAKEOVER_ALREADY_PENDING` |

### PvP : OPA

| Méthode | Route | | Corps → Réponse |
|---|---|---|---|
| GET | `/territories/:insee/takeover-quote` | 🔒 | → `{ territoryValue, offerAmount, defenseCost, breakFee, eligible, reasons[] }` : les montants qui seraient figés maintenant (docs/05, 5.5 ; encaisse d'abord). Raisons, dans l'ordre : `FORBIDDEN` (commune libre ou à soi, seule raison dans ce cas), `CAPITAL_IMMUNE`, `SHIELD_ACTIVE`, `NEWBIE_PROTECTION` (défenseur protégé 72 h, ou compte de l'attaquant de moins de 7 jours), `TAKEOVER_ALREADY_PENDING`, `TAKEOVER_LIMIT`, `TAKEOVER_COOLDOWN`, `TARGET_TOO_SMALL`, `TERRITORY_LIMIT_REACHED`, `INSUFFICIENT_FUNDS` ; sans doublon. `TERRITORY_NOT_FOUND` si le code est inconnu |
| POST | `/territories/:insee/takeovers` | 🔒💰 | → `{ takeover, wallet }` : OPA `pending`, 24 h pour répondre ; `offerAmount` bloqué (débité en `takeover_escrow`) ; notification `takeover_received` au défenseur (et en direct sur `/events`) ; l'attaquant perd sa protection débutant. Refus : la première raison du devis (403/409), `INSUFFICIENT_FUNDS` avec `details.missing`. Moteur : `backend/src/modules/takeovers/lancement.ts` |
| GET | `/me/takeovers?role=attacker\|defender&status=pending` | 🔒 | → `{ takeovers }` : mes OPA (100 au plus), les plus récentes d'abord ; `role` et `status` facultatifs. Résout d'abord les OPA échues |
| GET | `/takeovers/:id` | 🔒 | → `{ takeover }` (attaquant ou défenseur seulement, sinon `NOT_FOUND`). Résout l'OPA si ses 24 h sont passées |
| POST | `/takeovers/:id/defend` | 🔒💰 | Défenseur : paie `defenseCost` (`takeover_defense`) et reçoit `breakFee` ; l'attaquant récupère `offerAmount − breakFee` (`takeover_refund`). → `defended`, `F += defenseCost`, bouclier 72 h. → `{ takeover, wallet }` |
| POST | `/takeovers/:id/accept` | 🔒 | Défenseur : vend tout de suite → `accepted` ; il reçoit `offerAmount` (`takeover_payout`), la commune passe à l'attaquant avec ses bâtiments et chantiers, bouclier 48 h. Même chose sans réponse au bout de 24 h → `succeeded` |
| POST | `/takeovers/:id/cancel` | 🔒💰 | Attaquant : retire l'offre → `cancelled` ; il récupère `offerAmount − breakFee`, l'indemnité est versée au défenseur |

Réponses : `FORBIDDEN` si ce n'est pas son rôle (le défenseur défend ou accepte, l'attaquant retire), `TAKEOVER_NOT_PENDING` si l'OPA est terminée, `INSUFFICIENT_FUNDS` pour une défense trop chère. Chaque issue envoie une notification `takeover_resolved` à l'autre joueur (aux deux pour `succeeded`). Les OPA échues sont résolues par la tâche `resolve-takeovers` (chaque minute) et dès qu'on lit : encaissement, fiche de la commune, `/takeovers/:id`, `/me/takeovers`. Moteur : `backend/src/modules/takeovers/issues.ts` et `reponses.ts`

### Quêtes, tutoriel, classement

| Méthode | Route | | Corps → Réponse |
|---|---|---|---|
| GET | `/me/quests` | 🔒 | → `{ date, resetsAt, quests[] }` : les 3 quêtes du jour (1 facile, 1 moyenne, 1 difficile), tirées au premier appel de la journée (heure de Paris, `date` = `AAAA-MM-JJ`) ; `resetsAt` = prochain minuit à Paris. Chaque quête : `{ id, slot, code, title, description, difficulty, eventType, target, progress, rewardCash, rewardGems, completedAt, claimedAt }`. Encaisse d'abord (un chantier fini fait avancer ses quêtes). Une quête réussie envoie le message `quest_completed`. Code : `backend/src/modules/quests/` |
| POST | `/me/quests/:id/claim` | 🔒💰 | → `{ quest, wallet }` : récompense versée (`quest_reward`). Erreurs : `NOT_FOUND` (pas à moi), `QUEST_NOT_CLAIMABLE` (pas finie ou déjà réclamée). Une quête d'un jour passé se réclame encore. `Idempotency-Key` accepté |
| GET | `/me/state-project` | 🔒 | → `{ week, endsAt, project }` : l'appel à projets de la semaine (`week` = lundi `AAAA-MM-JJ` à Paris, `endsAt` = lundi suivant minuit). `project` : `{ code, title, description, target, progress, rewardCash, rewardGems, completedAt }`. Encaisse d'abord (un chantier fini compte). Pas de réclamation : réussi, la prime est versée tout de suite (`quest_reward`) et un message `project_completed` est écrit. Règles : [05](05-equilibrage.md) § 5.11 |
| GET | `/tutorial` | 🔒 | → `{ steps[], completedAt, skipped }` ; chaque étape : `{ key, position, title, body, anchor, validatedBy, rewardCash, rewardGems, completedAt }`. Encaisse d'abord (le premier chantier fini valide « Construis »). Étapes validées par le serveur : achat (5), premier chantier **fini** (6), clic sur « Encaisser » même s'il rapporte 0 (7), classement vu (10, par `/events/track`), dans n'importe quel ordre. Code : `backend/src/modules/tutorial/` |
| POST | `/tutorial/:stepKey/complete` | 🔒 | → même réponse + `wallet`. Seulement pour les étapes `validatedBy = 'client'` (`FORBIDDEN` sinon, `NOT_FOUND` si la clé est inconnue) ; les autres sont validées par le serveur quand l'action a lieu. Rejouer une étape faite ne fait rien ; après « Passer » ou une fois fini, rien ne change |
| POST | `/tutorial/skip` | 🔒 | → même réponse que `GET /tutorial` : passe le tutoriel (pas de récompense pour les étapes non faites ; plus aucune étape ne compte ensuite) |
| POST | `/events/track` | 🔒 | `{ type: 'territory_visited' \| 'zone_visited' \| 'leaderboard_viewed', ref }` → 204 : fait avancer quêtes et tutoriel (60 par minute et par joueur, sinon `RATE_LIMITED`). Une même commune ou zone ne compte qu'une fois par jour. `territory_visited` : code INSEE existant (`NOT_FOUND` sinon) ; `zone_visited` : code de zone (`VALIDATION_ERROR` sinon), `MET` accepté mais ne compte pas. Code : `backend/src/modules/evenements/suivi.ts` |
| GET | `/leaderboard?scope=national\|metropole\|outre_mer\|region:84&cursor=` | | → `{ scope, players[], nextCursor, me, updatedAt }` ; chaque ligne : `{ rank, pseudo, avatar, markerColor, netWorth, territories, rankLevel, title }`, 50 par page ; `me` = ma ligne si je suis connecté et dans la portée ; `updatedAt` = dernier passage de la tâche `leaderboard`. Hors national : les joueurs qui possèdent au moins une commune dans la portée, classés par patrimoine total. Seuls les comptes actifs sont classés (ni bannis ni endormis) ; à patrimoine égal, le compte le plus ancien passe devant. Simple lecture : « classement vu » passe par `/events/track`. Code : `backend/src/modules/leaderboard/` |
| GET | `/players/:pseudo` | | → `{ pseudo, avatar, markerColor, rankLevel, title, netWorth, nationalRank, createdAt, territories[] }` : profil public (`title` : titre de maire porté, ou `null`) (ni cash, ni gemmes). `NOT_FOUND` si le pseudo est inconnu ou le compte banni (un compte endormi reste visible). Pseudo sans tenir compte des majuscules ; communes : la capitale d'abord |
| GET | `/status` | | → `{ maintenance: string \| null, banner: { text, until \| null } \| null, settings: { price, income, building }, events: [{ title, endsAt, price, income, building }] }` : messages de l'équipe, réglages à chaud du moment en % (100 = normal) et événements en cours, relus chaque minute par le front ; une bannière ou un événement échu n'est plus renvoyé. Code : `backend/src/modules/site/routes.ts` |
| POST | `/reports` | 🔒 | `{ body: 10..2000, page? }` → 204 : « Signaler un bug » (5 par 24 h et par joueur, sinon `RATE_LIMITED` ; le corps `page` est le chemin de la page, sans paramètres). Marche aussi en maintenance ou suspendu |
| GET | `/roadmap` | | → `{ features[] }` : la feuille de route publique, dans l’ordre ; chaque ligne : `{ code, category, status, title, summary, details[] }` (`category` : `social` | `gameplay` | `economy` ; `status` : `planned` | `in_progress` | `released`). Cache 5 min. Code : `backend/src/modules/roadmap/` |

Contrat : `shared/src/api/quetes.ts`, `projets.ts`, `tutoriel.ts`, `classement.ts` ; règles dans [05-equilibrage.md](05-equilibrage.md#57-quêtes-et-tutoriel) (5.4 et 5.7).

### Notifications et temps réel

| Méthode | Route | | Corps → Réponse |
|---|---|---|---|
| GET | `/me/notifications?before=<id>&limit=20` | 🔒 | → `{ notifications, nextCursor, unreadNotifications }`, les plus récents d'abord (50 au plus par page). Types (`kind`) : `building_done`, `takeover_received`, `takeover_resolved`, `inactivity_warning`, `inactivity_released`, `quest_completed`, `rank_up`, `gift_received`, `report_closed`, `project_completed`, `announcement` (annonce de l'équipe à tous, `{ message }`), `community_dissolved` (`{ name, territoryName }`), `twinning` (`{ event, insee, name, otherInsee, otherName, pseudo, pct? }`, § 5.15) ; contenu de chacun dans `shared/src/api/notifications.ts`. `nextCursor` = `before` de la page suivante. Encaisse d'abord (les chantiers finis ont leur message) ; un type inconnu du contrat n'est pas listé. Code : `backend/src/modules/notifications/liste.ts` |
| POST | `/me/notifications/read` | 🔒 | `{ ids[] }` (1 à 100) ou `{ all: true }` → `{ unreadNotifications }` ; seulement ses propres messages |
| GET | `/events` | 🔒 | Flux SSE (`event: <type>` puis `data: <JSON>`) : `takeover.received`, `takeover.resolved`, `building.done` (le message du centre de notifications), `wallet.changed` (`{ cash, gems, incomePerHour }`, après une issue d'OPA ou un rachat pour inactivité), `quest.completed` (le message `quest_completed` : `{ questId, code, title, rewardCash, rewardGems }`), `rank.up` (le message `rank_up` : `{ rankLevel, previousLevel, maxTerritories }`, écrit par la tâche `leaderboard`). Pas d'événement pour l'avertissement d'inactivité. Voir ci-dessous |

Le flux relit la table `notifications` : tant qu'un joueur écoute, un passage chaque seconde termine ce qui est dû pour ceux qui regardent (OPA échues, chantiers finis : à la seconde près, sans attendre une action), puis envoie les messages écrits depuis le passage d'avant, quelle que soit la route ou la tâche qui les a écrits. Rien d'une transaction annulée n'est envoyé. Un commentaire `: ping` toutes les 25 s garde la connexion ouverte ; `retry: 5000` : le navigateur se reconnecte seul au bout de 5 s. 5 onglets par joueur au plus (le plus ancien est fermé). Pas de rattrapage à la reconnexion : le front relit `/me` et `/me/notifications` à chaque ouverture du flux. Un seul serveur pour l'instant (les abonnés sont en mémoire). Code : `backend/src/modules/notifications/direct.ts` et `routes.ts`

### Mails de rappel (migration 019)

Tâche `send-mails` (toutes les 5 min, seulement si `BREVO_API_KEY` et `IP_SALT` sont remplis) : un mail par Brevo à J+7 sans venir (« les habitants de … ont besoin de toi », joueurs qui ont une commune), pour chaque `inactivity_warning` (J+11) et pour chaque `takeover_received` si le joueur n'est pas venu depuis 1 h. Notifications de moins de 24 h seulement ; jamais deux fois le même mail (`email_log`) ; rien aux joueurs désinscrits. Code : `backend/src/modules/mails/`.

| Méthode | Route | | Corps → Réponse |
|---|---|---|---|
| GET | `/mails/stop?u=<id>&t=<jeton>` | — | Page HTML avec un bouton « Ne plus recevoir ces mails » (ouvrir le lien ne suffit pas : un robot de messagerie ne désinscrit personne). Jeton faux → 400 |
| POST | `/mails/stop?u=<id>&t=<jeton>` | — | Désinscrit (`users.email_opt_out = 1`) → page HTML. Accepté sans `Origin` : la messagerie l'envoie en un clic (`List-Unsubscribe-Post`). Jeton = HMAC-SHA256 de `IP_SALT` |

### Boutique ([05](05-equilibrage.md) § 5.8)

Fermée tant qu'aucun objet n'est en vente (`shop_items.is_active = 1`) : la liste est vide et l'achat répond `SHOP_ITEM_UNAVAILABLE`.

| Méthode | Route | | |
|---|---|---|---|
| GET | `/shop/items` | | → `{ items: [{ sku, name, kind, priceGems, priceCash, durationSeconds, maxPerUser, owned, activeUntil, skin, title, equipped }] }` : les objets en vente ; `owned` (achats déjà faits) et `activeUntil` (fin d'un boost en cours) seulement si connecté, sinon 0 et `null` |
| POST | `/shop/purchase` | 🔒💰 | `{ sku, currency: 'gems' \| 'cash' }` → `{ item, wallet }`. Encaisse d'abord, paie (`wallet.apply`, raison `shop_purchase`, réf. `user_item`), puis applique l'effet : 2ᵉ file (`users.build_queue_slots`), emplacement (`users.extra_territory_slots`, limite recalculée), boost (24 h, lu dans le calendrier du joueur). Erreurs : `SHOP_ITEM_UNAVAILABLE`, `SHOP_LIMIT_REACHED`, `INSUFFICIENT_FUNDS` (avec `details.missing` et `details.currency`) |
| POST | `/shop/equip` | 🔒 | `{ sku, kind? }` (ou `{ sku: null }` pour aucun ; `kind` : `marker_skin` par défaut, ou `title`) → `{ items }`. Porte un de mes styles sur la carte ou un de mes titres (`user_items.is_equipped`) : un style et un titre au plus, vu par tous dans `/map/territories`. Un style acheté est porté tout de suite. Marche même boutique fermée. Erreur : `SHOP_ITEM_UNAVAILABLE` (style pas à moi) |
| POST | `/shop/festival` | 🔒💰 | `{ insee, kind? }` → `{ wallet }`. Fête dans une de mes communes (`territory_festivals`, réf. `territory_festival`). `kind` : `locale` (par défaut : 15 gemmes, +30 %, +45 % en haute saison, 24 h), `longue` (25 gemmes, 48 h), `noel` (20 gemmes, 24 h, semaine d'hiver seulement, +35 %, +50 % en montagne), `intercommunale` (45 gemmes, 24 h, +20 % sur chaque commune de sa communauté : une ligne par commune, le prix noté sur la première). Erreurs : `SHOP_ITEM_UNAVAILABLE` (boutique fermée, Noël hors hiver, commune sans communauté), `TERRITORY_NOT_FOUND`, `FORBIDDEN` (pas à moi), `SHOP_LIMIT_REACHED` (fête en cours, `details.activeUntil`), `INSUFFICIENT_FUNDS` |
| PUT | `/shop/coat-of-arms` | 🔒💰 | `{ partition, colors: [émail, émail], charge }` → `{ coatOfArms, wallet }`. Mon blason (`users.coat_of_arms`) : 40 gemmes la première fois (boutique ouverte, réf. `user`), puis sans frais. Vu dans `/me` (`coatOfArms`), la fiche (`owner.coatOfArms`), `/leaderboard` et `/players/:pseudo`. Erreurs : `SHOP_ITEM_UNAVAILABLE` (boutique fermée), `INSUFFICIENT_FUNDS` |
| POST | `/shop/speedup` | 🔒💰 | `{ buildingId }` → `{ wallet }`. Finit tout de suite un de mes chantiers s'il reste **2 h au plus** : 1 gemme par tranche de 10 min commencée (réf. `building`). Erreurs : `SHOP_ITEM_UNAVAILABLE`, `NO_WORKS_IN_PROGRESS`, `SHOP_LIMIT_REACHED` (plus de 2 h, `details.availableAt`), `INSUFFICIENT_FUNDS` |

### Paiements : gemmes en euros (01/12/2026)

**Fermés** tant que `STRIPE_SECRET_KEY` et `STRIPE_WEBHOOK_SECRET` ne sont pas posés sur le serveur ([10](10-admin.md) § 4 ter) : `enabled: false`, le reste répond `FEATURE_DISABLED` (503). Packs : `PACKS_GEMMES` de balance.ts ([05](05-equilibrage.md) § 5.8). Stripe est appelé sans bibliothèque (`backend/src/modules/paiements/stripe.ts`).

| Méthode | Route | | |
|---|---|---|---|
| GET | `/payments` | | → `{ enabled }` : la vente en euros est-elle ouverte pour moi ? Avec une clé Stripe de test (`sk_test_` / `rk_test_`), seulement pour les admins (`ADMIN_EMAILS` ou grade admin) ; le reste du monde voit `false` et `/checkout` répond `FEATURE_DISABLED` |
| POST | `/payments/checkout` | 🔒 | `{ pack, waiver: true }` (`pack` : `gemmes_100`, `gemmes_275`, `gemmes_600`, `gemmes_1300` ; `waiver` : la case « je renonce à mon droit de rétractation », obligatoire) → `{ url }`. Écrit une commande `payment_orders` puis crée la page de paiement Stripe (Checkout, en euros) ; le front y envoie le joueur, qui revient sur `/?paiement=ok` ou `/?paiement=annule`. Erreur : `INTERNAL_ERROR` 502 si Stripe ne répond pas (commande `failed`) |
| POST | `/payments/stripe/webhook` | | Appelé par Stripe, sans `Origin` ni session : corps brut vérifié avec l'en-tête `Stripe-Signature` (HMAC-SHA256, 5 min de tolérance), sinon `VALIDATION_ERROR` 400. `checkout.session.completed` ou `async_payment_succeeded` payé, au bon montant → commande `paid` + gemmes (`gems_purchase`), une seule fois ; `expired` ou `async_payment_failed` → `failed`. → `{ received: true }` |

### Administration

| Méthode | Route | | |
|---|---|---|---|
| GET | `/admin/health` | | état du serveur, de la base, dernière exécution des tâches (sans 🛡️ pour la supervision, sans données sensibles) |
| GET | `/admin/me` | 🛡️ équipe | grade du compte connecté (`moderator` ou `admin`) ; 401 sans session, 403 pour un joueur |
| GET | `/admin/overview` | 🛡️ équipe | dashboard : joueurs actifs 24 h / 7 j / 14 j, communes possédées par zone, soldes et revenu par heure, OPA, signalements et alertes à traiter, tâches, taille de la base, disque libre, `daily[]` : 14 derniers jours (UTC) `{ day, signups, active }` (active = joueurs avec un mouvement d'argent), `season` : `{ code, name, endsAt, effectsActive, profiles: { littoral, montagne, rural }, hazard }` (saison de la semaine, bonus coupés pendant la bêta ; `hazard` : aléa climatique de la semaine `{ code, name, startsAt, endsAt }` ou `null`) |
| GET | `/admin/players?q&role&status` | 🛡️ équipe | recherche (pseudo ou e-mail en morceau, id Google ou n° exact), filtres grade et statut (`suspended` compris), 50 max |
| GET | `/admin/players/:id` | 🛡️ équipe | fiche : soldes, revenu, communes, 50 transactions, 30 OPA, 20 connexions (empreintes hachées), notes, journal d'audit |
| POST | `/admin/players/:id/notes` · PATCH/DELETE `/admin/notes/:id` | 🛡️ équipe | notes de l'équipe (`{ body }`) |
| POST | `/admin/players/:id/suspend` · `/unsuspend` | 🛡️ équipe | `{ hours: 1..720, reason }` : lecture seule, toute écriture → 403 `ACCOUNT_SUSPENDED` avec le motif |
| POST | `/admin/players/:id/ban` · `/unban` | 🛡️ admin | `{ reason }` ; bannir efface les sessions |
| PUT | `/admin/players/:id/role` | 🛡️ admin | `{ role: player\|moderator\|admin, reason }` |
| POST | `/admin/players/:id/reset` | 🛡️ admin | `{ reason }` : communes, bâtiments et OPA en cours libérés, argent gardé |
| POST | `/admin/players/:id/adjust` | 🛡️ admin | `{ currency, amount ≠ 0, reason }` par `wallet.apply` (`admin_adjustment`) |
| GET | `/admin/territories?q&filter` | 🛡️ équipe | communes : nom (même recherche que la carte) ou code INSEE, filtre `owned`, `free`, `forced`, `takeover` ; 50 max, plus peuplées d'abord |
| PUT | `/admin/territories/:insee/price` | 🛡️ admin | `{ price, reason }` : prix d'achat forcé ; `price: null` = retour au calcul auto (V0) |
| GET | `/admin/takeovers?status` | 🛡️ équipe | OPA d'un statut (`pending` par défaut ; les échues sont d'abord résolues), 50 plus récentes |
| POST | `/admin/takeovers/:id/force` · `/cancel` | 🛡️ admin | `{ reason }` : forcer = la commune passe tout de suite à l'attaquant (comme au bout des 24 h) ; annuler = l'attaquant récupère toute son offre (`voided`). 409 `TAKEOVER_NOT_PENDING` si elle est finie |
| PUT | `/admin/site/maintenance` | 🛡️ admin | `{ message \| null }` (3 à 300 caractères) : maintenance ; toute écriture d'un joueur → 503 `MAINTENANCE` avec le message. L'équipe passe ; lire, se connecter, ses messages et `/reports` restent ouverts. `null` = coupée |
| PUT | `/admin/site/banner` | 🛡️ admin | `{ text \| null, hours: 1..720 \| null }` : bannière d'annonce pour tous ; `hours: null` = sans fin, `text: null` = retirée |
| POST | `/admin/gifts` | 🛡️ admin | `{ playerId?, currency, amount: 1..10⁹, reason }` → `{ count }` : cadeau à un joueur, ou sans `playerId` à tous les joueurs actifs (sauf soi), par `wallet.apply` (`admin_adjustment`) ; chacun reçoit le message `gift_received` avec le motif. Jamais à soi (403) |
| GET | `/admin/backups` | 🛡️ équipe | → `{ backups[], directory }` : copies de la base sur le serveur, les plus récentes d'abord (`{ name, bytes, createdAt }`) ; `directory: null` pour une base en mémoire |
| POST | `/admin/backups` | 🛡️ admin | → `{ backup, deleted }` : copie à chaud de la base, puis on ne garde que les 20 dernières. 429 si une copie est déjà en cours, 507 `DISK_FULL` si le disque est trop plein. Ni restauration ni téléchargement par le web (docs/03 § 3.5) |
| GET | `/admin/reports?status` | 🛡️ équipe | signalements d'un statut (`open` par défaut, `in_progress`, `resolved`, `rejected`), 100 plus récents |
| PATCH | `/admin/reports/:id` | 🛡️ équipe | `{ status, note \| null }` : la note reste dans l'équipe. Passer à `resolved` ou `rejected` (la première fois) envoie au joueur le message `report_closed` |
| GET | `/admin/live-config` | 🛡️ équipe | → `{ base, effective, versions[], events[] }` : réglages permanents, réglages du moment (événements compris), 20 derniers changements (`{ id, price, income, building, reason, startsAt, by }`), 30 derniers événements (`{ id, title, …, startsAt, endsAt, cancelledAt, status: upcoming \| active \| ended \| cancelled, by }`) |
| PUT | `/admin/live-config` | 🛡️ admin | `{ price, income, building: 25..400, reason }` : nouveaux réglages permanents en %, dès maintenant (docs/05 § 5.10). Audit `config.update` |
| GET | `/admin/shop` | 🛡️ équipe | → `{ items: [{ sku, name, kind, priceGems, priceCash, isActive, sold, gemsSpent, cashSpent }], festivals: { count, gems }, speedups: { count, gems } }` : tous les objets de `shop_items` (en vente ou non) et ce qu'ils ont rapporté |
| PATCH | `/admin/shop/:sku` | 🛡️ admin | `{ isActive?, priceGems?, priceCash? }` (prix `null` = pas vendu dans cette monnaie, au moins un prix) : met en vente ou retire, change un prix sans redéployer. Audit `shop.item` |
| POST | `/admin/events` | 🛡️ admin | `{ title (3 à 80), price, income, building: 25..400, startsAt?, hours: 1..720 }` : événement daté ; un début absent ou passé part de maintenant, au plus tard dans 90 jours (sinon 400). Fin automatique. Audit `event.create` |
| POST | `/admin/events/:id/cancel` | 🛡️ admin | arrête un événement à venir ou en cours (`cancelled_at` = maintenant) ; 409 s'il est déjà fini ou annulé. Audit `event.cancel` |
| GET | `/admin/cheat-alerts` | 🛡️ équipe | → `{ alerts[] }` recalculées à chaque lecture, non classées d'abord : `{ key, rule, players[], count, currency, at, review }`. Règles : `shared_ip` (même IP hachée pour 2 comptes ou plus, 30 j), `balance_jump` (argent apparu hors du registre : solde avant un mouvement ≠ solde laissé par le précédent, ou solde du compte ≠ dernier mouvement, 7 j), `repeat_takeovers` (3 OPA ou plus entre les deux mêmes joueurs, dans un sens ou l'autre, 7 j) |
| POST | `/admin/cheat-alerts/review` | 🛡️ équipe | `{ key, note (3 à 500) }` : classe une alerte du moment ; 404 si elle n'existe plus, 409 si déjà classée. Un fait nouveau change la clé : l'alerte revient. Audit `alert.review` |
| GET | `/admin/logs/activity?q` | 🛡️ équipe | → `{ rows[] }` : 100 derniers mouvements d'argent (`wallet_transactions`) ; `q` = pseudo (morceau) ou n° du joueur |
| GET | `/admin/logs/audit?q` | 🛡️ équipe | → `{ rows[] }` : 100 dernières lignes de `admin_audit` ; `q` = début d'action, auteur (morceau) ou n° de la cible |
| GET | `/admin/logs/errors` | 🛡️ équipe | → `{ rows[] }` : 100 dernières erreurs, `{ source: api \| job, place, message, at }` (erreurs 500 notées par l'API, tâches planifiées en erreur) |
| GET | `/admin/export/:quoi` | 🛡️ admin | fichier CSV (« ; », BOM, heure de Paris, formules neutralisées) : `players` (e-mails compris), `audit` (tout), `activity` (30 j). 400 pour un autre nom. Audit `export.csv` |

Actions du dashboard : 204 (sauf `/admin/gifts`), motif obligatoire sur les joueurs, les communes et les OPA, une ligne dans `admin_audit` (en ajout seul). Jamais sur soi, seulement sur un grade plus petit ; un admin d'office (`ADMIN_EMAILS`) est intouchable.
| POST | `/admin/jobs/:name/run` | 🛡️ | lance une tâche à la main |
| POST | `/admin/wallet-adjustments` | 🛡️ | correction tracée (`admin_adjustment`) |

## 4.3 Flux principaux

### Connexion Google

```mermaid
sequenceDiagram
  participant N as Navigateur
  participant G as Google
  participant A as API
  participant D as SQLite
  N->>G: clic « Se connecter avec Google »
  G-->>N: jeton d'identité (JWT signé)
  N->>A: POST /auth/google { credential }
  A->>A: verifyIdToken (audience = GOOGLE_CLIENT_ID, e-mail vérifié)
  A->>D: BEGIN, puis utilisateur existe ? sinon INSERT users + wallet_transactions(signup_bonus), puis INSERT sessions, puis COMMIT
  A-->>N: Set-Cookie sid=..., puis { user, isNew }
  N->>N: isNew → lance le tutoriel
```

### Achat d'une commune

```mermaid
sequenceDiagram
  participant N as Navigateur
  participant A as API
  participant D as SQLite
  N->>A: POST /territories/01001/buy (Idempotency-Key)
  A->>D: BEGIN IMMEDIATE
  A->>D: encaisser les revenus en attente (chantiers finis compris)
  A->>D: territoire existe et libre ? limite de territoires ? cash ≥ V0 ?
  A->>D: UPDATE territories (owner, bouclier 12 h), puis wallet.apply(-V0, territory_purchase), puis historique
  A->>D: progression quêtes + tutoriel (territory_bought)
  A->>D: COMMIT
  A-->>N: { territory, wallet }
  N->>N: TanStack Query invalide /me et la tuile de carte
```

### OPA

```mermaid
sequenceDiagram
  participant AT as Attaquant
  participant A as API
  participant DF as Défenseur
  participant J as Tâche resolve-takeovers
  AT->>A: GET takeover-quote
  AT->>A: POST takeovers
  A->>A: vérifs (bouclier, capitale, débutant, limites, délai 7 j, taille de la cible)
  A->>A: séquestre : wallet.apply(-offre, takeover_escrow)
  A-->>DF: notification + SSE takeover.received (24 h pour réagir)
  alt le défenseur se défend
    DF->>A: POST defend → paie defenseCost → F += defenseCost, bouclier 72 h
    A->>AT: remboursement offre − indemnité, puis indemnité au défenseur
  else le défenseur accepte
    DF->>A: POST accept → transfert immédiat, le défenseur reçoit l'offre
  else personne ne bouge
    J->>A: expires_at dépassé → transfert, le défenseur reçoit l'offre, bouclier 48 h pour l'attaquant
  end
```

## 4.4 Côté front : qui appelle quoi

| Écran | Appels |
|---|---|
| Carte | `/map/zones` (une fois), `/map/territories` à chaque fin de déplacement (anti-rebond 300 ms, cache par tuile de bbox arrondie) |
| Barre du haut (HUD) | `/me` toutes les 60 s ; entre deux appels, le cash affiché **monte en continu** côté client (revenu/h ÷ 3600 chaque seconde, plafond 48 h, `useCashEnDirect`), le serveur reste la référence. Chantier en cours : `/me/construction-queue`, relue juste après la fin du prochain chantier (le serveur le termine à la lecture), minuteur à la seconde ; un clic ouvre l'onglet « Bâtiments » de la commune (`frontend/src/hud/ChantierEnCours.tsx`) |
| Fiche commune | `/territories/:insee`, puis actions `buy`, `sell`, `takeover-quote`. Acheter et vendre passent par une confirmation avec aperçu (formules de `shared/`) ; une clé `Idempotency-Key` par confirmation (`frontend/src/panels/ActionsFiche.tsx`). Après un refus, la fiche et `/me` sont relus. Onglet « Bâtiments » (communes à soi) : `/building-types` (catalogue, 1 h), construire `POST …/buildings`, améliorer `…/upgrade`, arrêter `…/cancel`, démolir `DELETE /buildings/:id`, chacun avec confirmation et aperçu (prix, durée, revenu avant → après) ; `Idempotency-Key` sauf pour démolir (`frontend/src/panels/OngletBatiments.tsx`) |
| Résumé au retour | `finishedWorks` de `/me` : chantiers finis pas encore vus (« Pendant ton absence » s'ils ont fini avant l'ouverture de la page) ; « Compris » → `POST /me/notifications/read` (`frontend/src/hud/ResumeRetour.tsx`) |
| Mes territoires | `/me/territories` à l'ouverture de la liste (barre du haut) ; un clic ouvre la fiche et amène la carte sur la commune |
| OPA (fiche commune) | Commune d'un rival : bouton « Lancer une OPA » (aperçu `montantsOpa`), puis `takeover-quote` à l'ouverture de la confirmation (montants figés par le serveur) et `POST …/takeovers` ; sinon, la raison en clair (`opa-texte.ts`). OPA en cours : compte à rebours et `GET /takeovers/:id` ; défenseur : « Défendre » (`defend`, bloqué si le cash manque) ou « Accepter » (`accept`) ; attaquant : « Retirer mon offre » (`cancel`). Chaque réponse passe par une confirmation, avec `Idempotency-Key` sauf pour accepter. Après coup, `/me`, la fiche et la carte sont relus (`frontend/src/panels/ActionsOpa.tsx`) |
| Mes OPA | `/me/takeovers?status=pending` toutes les 60 s, sous la barre du haut : OPA reçues d'abord (orange), puis lancées, avec le temps restant ; un clic ouvre la fiche (`frontend/src/hud/MesOpa.tsx`). Légende des couleurs de la carte (rival, OPA en cours, bouclier) en bas à gauche (`frontend/src/hud/Legende.tsx`) |
| Notifications | Flux SSE `/events` ouvert tant que le joueur est connecté (`frontend/src/api/direct.ts`) : `wallet.changed` pose le solde, les autres relisent `/me` (mes OPA, centre de notifications compris), la fiche de la commune et la carte. Petits messages (toasts) : OPA reçue (« Réagir »), OPA terminée par l'autre joueur ou sans réponse ; rien pour ses propres actions ni pour un chantier fini (le résumé s'en charge). À chaque reconnexion, `/me`, les fiches et la carte sont relus ; après une réponse d'erreur (502, 401), le front rouvre le flux au bout de 10 s. Centre de notifications : volet « Messages » de la barre du haut, pastille = `unreadNotifications`, `/me/notifications` page par page ; un clic marque le message lu et ouvre la commune, « Tout marquer comme lu » → `{ all: true }` (`frontend/src/hud/CentreMessages.tsx`) |
| Erreurs | Une action refusée s'affiche à côté de son bouton. Une relecture en arrière-plan qui échoue (l'écran garde l'ancienne valeur) ou un échec du centre de notifications s'affiche en petit message rouge (`QueryCache` dans `frontend/src/main.tsx`, `frontend/src/hud/Toasts.tsx`) |
| Tutoriel | `/tutorial` au démarrage (relu avec `/me`) ; la bulle du tutoriel entoure `[data-tuto~="<ui_anchor>"]` |
