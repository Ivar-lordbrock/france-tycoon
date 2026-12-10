# 5. Formules d'équilibrage

Toutes les constantes ci-dessous vivent dans **un seul fichier**, `shared/src/balance.ts` (5.1 depuis l'étape 1 ; capital de départ, protection débutant, revenu du sol et valeur d'un territoire depuis l'étape 2 ; bâtiments, revenus et limites à l'étape 3 ; OPA, patrimoine et inactivité à l'étape 4 ; rangs, quêtes et jour de Paris à l'étape 5), importé par le serveur (qui fait foi), par le front (aperçus) et par le script d'import (valeurs des communes). Les paramètres propres à chaque bâtiment sont dans la table `building_types` ([002_seed.sql](../backend/src/db/migrations/002_seed.sql), valeurs remplacées par [003_economie_etape3.sql](../backend/src/db/migrations/003_economie_etape3.sql)).

Notations : `P` population, `I` score d'infrastructures, `L` niveau, `arrondi_N` arrondi à N près, `plafond_N` arrondi au-dessus à N près, `⌊x⌋` partie entière.

## 5.1 Valeur d'une commune

### Score d'infrastructures

`I = Σ w_k × n_k`

`n_k` = nombre d'équipements de la catégorie k : BPE en priorité (Métropole, DROM), OpenStreetMap sinon (COM) ; gares, aéroports, ports, monuments et musées viennent toujours d'OSM.

| Catégorie | Poids w | | Catégorie | Poids w |
|---|---|---|---|---|
| commerce | 1 | | restaurant | 1 |
| service | 1 | | **gare** | **40** |
| santé | 2 | | **aéroport** | **150** |
| éducation | 2 | | **port** | **60** |
| sport et loisirs | 1 | | **monument** | **12** |
| hôtel | 2 | | **musée / attraction** | **8** |

### Valeur de base (prix d'achat d'une commune libre)

**`V0 = arrondi_100( 3 000 + 30 × P^0,9 + 1 200 × I^0,8 )`**

- Les exposants < 1 évitent que Paris coûte des milliards : la valeur grandit moins vite que la population.
- Le terme `I` donne leur prix aux petites communes touristiques (Le Mont-Saint-Michel, 23 habitants, vaut plus qu'un bourg de 800).

### Facteur de taille et emplacements

- **`f_T = borne( √(V0 / 10 000) ; 1 ; 60 )`** — multiplie le coût et le revenu des bâtiments : construire à Lyon coûte et rapporte plus qu'au village, avec le **même temps de retour**.
- **`Emplacements = borne( 2 + ⌊2 × log10(1 + P)⌋ ; 3 ; 16 )`** — une grande ville accueille plus de bâtiments.

Les équipements viennent de `npm run import:bpe` (INSEE : domaines A services, B commerces, C éducation, D santé, F sports et loisirs, G tourisme ; A504 = restaurant ; hôtels, campings et auberges = hôtel ; domaine E transports ignoré) et de `npm run import:osm` (OpenStreetMap). Les deux recalculent I, V0 et les emplacements à la fin.

### Exemples (valeurs réelles de population ; équipements estimés en attendant l'import BPE/OSM)

| Commune | Zone | Pop. | I | **V0** | f_T | Empl. | Revenu du sol /h | OPA sur le terrain nu |
|---|---|---|---|---|---|---|---|---|
| L'Abergement-Clémenciat (01) | MET | 859 | 7 | **21 800** | 1,5 | 7 | 218 | 32 700 |
| Saint-Véran (05) | MET | 160 | 57 | **36 400** | 1,9 | 6 | 364 | 54 600 |
| Le Mont-Saint-Michel (50) | MET | 23 | 221 | **93 600** | 3,1 | 4 | 936 | 140 400 |
| Pointe-à-Pitre (971) | GP | 15 040 | 1 702 | **636 700** | 8,0 | 10 | 6 367 | 955 100 |
| Papeete (987) | PF | 26 654 | 1 816 | **777 400** | 8,8 | 10 | 7 774 | 1 166 100 |
| Annecy (74) | MET | 132 117 | 4 870 | **2 291 500** | 15,1 | 12 | 22 915 | 3 437 300 |
| Lyon (69) | MET | 519 127 | 35 740 | **9 448 700** | 30,7 | 13 | 94 487 | 14 173 100 |
| Paris (75) | MET | 2 103 778 | 191 340 | **34 886 300** | 59,1 | 14 | 348 863 | 52 329 500 |

Capital de départ : **50 000 ₮** (`CAPITAL_DEPART`, protection débutant 72 h : `PROTECTION_DEBUTANT_S`) → un village moyen **et** de quoi le bâtir dès le premier jour (relevé en ligne du 24/11/2026 : prix médian 10 200 ₮ sous 200 hab., 19 900 ₮ de 200 à 499 hab., 35 100 ₮ de 500 à 999 hab. ; avec 30 000 ₮, il restait ~10 000 ₮ pour bâtir) ; Paris est l'objectif de fin de partie.

## 5.2 Bâtiments

Décidé au début de l'étape 3 (17/11/2026, voir [idees.md](idees.md#décisions-prises)) : **tous les bâtiments s'arrêtent au niveau 5**, chaque niveau coûte plus cher que le précédent, et les chantiers durent longtemps, **en temps réel** (jusqu'à 48 h pour une gare niveau 5).

Pour un bâtiment de type b au niveau L (1 à 5), sur un territoire de facteur f_T :

- **Coût du niveau L** : `C(L) = arrondi_10( C_base × f_T × 2^(L−1) )` (le coût double à chaque niveau)
- **Revenu au niveau L** : `R(L) = arrondi( R_base × f_T × 1,7^(L−1) )` (chaque niveau rapporte 70 % de plus que le précédent)
- **Durée du chantier** : `T(L) = T_base × 2^(L−1)` (chaque niveau prend deux fois plus de temps)
- **Temps de retour marginal** : `C(L) / (R(L) − R(L−1))` → pour une Résidence, environ 15 h au niveau 1, 43 h au niveau 2, 50 h au niveau 3, 59 h au niveau 4 et 70 h au niveau 5. Remplir ses emplacements reste plus rentable que monter les niveaux, puis il faut viser une plus grande commune.

| Bâtiment | C_base | R_base /h | Empl. | Conditions | T_base (niveau 1 → 5) | Effet |
|---|---|---|---|---|---|---|
| Résidence | 3 000 | 200 | 1 | — | 10 min → 2 h 40 | |
| Commerce de proximité | 5 500 | 350 | 1 | P ≥ 200 | 20 min → 5 h 20 | |
| Usine | 15 000 | 900 | 2 | P ≥ 1 000, max 2 | 1 h → 16 h | |
| Quartier d'affaires | 40 000 | 2 400 | 2 | P ≥ 20 000, max 2 | 2 h → 32 h | |
| Équipement public | 8 000 | 0 | 1 | max 1 | 30 min → 8 h | **+8 % par niveau** sur tout le territoire (+40 % au niveau 5) |
| **Gare** | 20 000 | 0 | 2 | P ≥ 2 000, max 1 | 3 h → 48 h | **+10 % par niveau** sur tout le territoire (+50 % au niveau 5) |
| **Siège social** | 40 000 × **2,5**^(L−1) (pas de f_T) | 0 | 2 | 1 par joueur | 1 h → 16 h | **+1 territoire max par niveau** ; sa commune devient la **capitale** (immunisée contre les OPA) |

- La gare ne demande pas de vraie gare dans la commune : seulement 2 000 habitants (l'Outre-mer n'a presque pas de trains). Elle est surtout intéressante dans les grandes villes, qui ont beaucoup d'emplacements à faire profiter du bonus.
- Exemple, Résidence au village (f_T = 1,48) :

| Niveau | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Coût | 4 430 | 8 860 | 17 720 | 35 440 | 70 870 |
| Revenu /h | 295 | 502 | 853 | 1 451 | 2 466 |
| Chantier | 10 min | 20 min | 40 min | 1 h 20 | 2 h 40 |

- Siège social : 40 000 → 100 000 → 250 000 → 625 000 → 1,56 M.
- Les valeurs de [002_seed.sql](../backend/src/db/migrations/002_seed.sql) (10 niveaux, ×1,4, durées ×1,5, pas de gare) sont remplacées par [003_economie_etape3.sql](../backend/src/db/migrations/003_economie_etape3.sql) (les migrations sont en ajout seul). Attention : dans la nouvelle formule, `income_growth` (1,7) n'est plus multiplié par L. Le tableau ci-dessus est vérifié par `backend/src/modules/buildings/routes.spec.ts` (catalogue servi + formules de balance.ts) : changer la migration, ce tableau et ce test ensemble.
- Gare : coût et bonus à régler pendant la bêta (étape 6).

Règles :
- Un chantier occupe une **file de construction**. **Une seule file** par joueur ; une 2ᵉ s'achètera plus tard (boutique, voir 5.8). Pendant une amélioration, le bâtiment continue de produire au niveau actuel.
- Premier chantier du tutoriel : 10 secondes (`DUREE_CHANTIER_TUTORIEL_S`), seulement pour le tout premier chantier du joueur et tant que le tutoriel n'est ni fini ni passé.
- **Annuler un chantier** : rembourse **tout** son coût ; le bâtiment reste à son niveau actuel (une première construction annulée supprime le bâtiment). La file se libère.
- Le coût d'un chantier compte dans `invested_cash` dès qu'il est payé ; une annulation le retire.
- Démolition : rembourse 30 % de `invested_cash`. Pas pendant un chantier (l'annuler d'abord). Le siège social ne se démolit pas.
- **Siège social et capitale** : sa commune devient la capitale dès le début du chantier ; annuler sa première construction enlève la capitale. Le +1 territoire par niveau compte quand le chantier est fini.
- **Déplacer la capitale** : le siège (niveau compris) part sur une autre de mes communes, s'il y a 2 emplacements libres et pas d'OPA en cours ; **le premier déplacement est gratuit, les suivants coûtent 5 gemmes** (`PRIX_DEPLACEMENT_CAPITALE_GEMMES`), sans délai entre deux (depuis le 10/12 ; avant : une fois tous les 7 jours). Construire le siège ne compte pas comme un déplacement. Bouton « En faire ma capitale » sur la fiche de mes communes. Pas pendant un chantier du siège.
- Pas d'accélération payante des chantiers en V1.

## 5.3 Revenus passifs

- **Revenu du sol** : `R_sol = arrondi( 1 % × V0 )` par heure (`revenuSol`, taux `TAUX_REVENU_SOL`) (temps de retour d'un terrain nu ≈ 100 h)
- **Revenu d'un territoire** : `R_T = ( R_sol + Σ R_b ) × ( 1 + Σ bonus_b / 100 )` — `bonus_b` = 8 × niveau de l'équipement public + 10 × niveau de la gare
- **Revenu du joueur** : `R_J = Σ R_T × ( 1 + boost )`, avec `boost ≤ 25 %` (boost de quête ou de boutique, jamais cumulés au-delà)

### Calcul hors ligne (différentiel temporel)

```
Δt     = min( maintenant − income_collected_at ; 48 h )
cumul  = Σ R_J × Δt + reste            (en ₮ × secondes, un entier)
gain   = ⌊ cumul / 3 600 ⌋
reste  = cumul mod 3 600               (gardé dans users.income_remainder)
```

Le calcul se fait **par morceaux** : si un chantier s'est terminé pendant l'absence, on calcule jusqu'à sa date de fin avec l'ancien revenu, on applique le nouveau niveau, puis on continue. Même chose à chaque changement du réglage des revenus (§ 5.10) : un événement ne compte que pendant ses dates. Le plafond de **48 h** (décidé à l'étape 3, au lieu de 24 h) ne punit pas un week-end d'absence et va avec les chantiers les plus longs ; au-delà, les revenus s'arrêtent jusqu'au retour du joueur.

Le **reste** évite de perdre les fractions : un joueur qui gagne 50 ₮/h et agit toutes les 30 s gagne 0,4 ₮ à chaque fois ; sans reste il ne toucherait jamais rien, avec le reste il touche bien 50 ₮ par heure (migration 004). Formules : `revenuCumule`, `partagerCumul`, `apportBatiment` (balance.ts) ; moteur : `backend/src/modules/income/revenus.ts`, vérifié en temps simulé par `revenus.spec.ts` (« on construit, on revient 2 h plus tard : 976 ₮ exactement »). Pas encore de boost : il arrive avec les quêtes et la boutique.

- Le revenu monte tout seul à l'écran ; le serveur l'encaisse à chaque action (avant un achat, un chantier…). Le bouton « Encaisser » sert au tutoriel et aux quêtes.
- Au retour, un **résumé** dit quels chantiers se sont terminés pendant l'absence (« la gare est passée au niveau 3 ») : `finishedWorks` de `GET /me`, jusqu'à ce que le joueur les marque lus. Les messages en direct arrivent à l'étape 4 (`building.done`).

## 5.4 Valeur, patrimoine, limites

- **Valeur d'un territoire** : `V_T = V0 + B + F` (`valeurTerritoire`) — `B` = somme des `invested_cash` de ses bâtiments, `F` = fortifications (défenses d'OPA)
- **Patrimoine** (classement, anti-acharnement des OPA) : `NW = cash + Σ V_T + séquestres d'OPA en cours` (`patrimoine` ; les gemmes ne comptent pas)
- **Achat** d'une commune libre : `V0`, sauf si un admin a forcé un prix (`territories.forced_price`, dashboard /admin) : on paie alors ce prix, jusqu'au retour au calcul auto
- **Vente à l'État** : `arrondi_100_inférieur( 70 % × V_T )`, où `V0` est plafonné au **prix payé** (`valeurRevente`) : une commune achetée sous 70 % de `V0` (réglage des prix, événement, prix forcé : 5.10) ne se revend pas aussitôt avec gain ; ses bâtiments sont **détruits** (chantier en cours compris) et la commune redevient libre au prix `V0` (même règle que l'inactivité, 5.6)
- **Limite de territoires** : `max_territories = min( 12 ; 4 + niveau du siège + bonus de rang + emplacement acheté )` ; une OPA sortante en cours compte comme un territoire réservé. On démarre avec **4 territoires** (au lieu de 3, depuis que le siège s'arrête au niveau 5) : 4 + 5 + 2 + 1 = 12, le maximum reste atteignable

| Rang | Patrimoine | Bonus |
|---|---|---|
| 0 Entrepreneur | 0 | — |
| 1 Notable | 250 000 | badge |
| 2 Baron | 2 500 000 | +1 territoire |
| 3 Magnat | 25 000 000 | +1 territoire, 2 OPA sortantes simultanées |
| 4 Tycoon | 250 000 000 | badge et skin exclusifs |

- **Rang** = le plus haut seuil atteint (`rangDuPatrimoine`), recalculé toutes les 10 min par la tâche `leaderboard` (`CLASSEMENT_TOUTES_LES_S`). Il **ne redescend jamais** (`nouveauRang`, décidé au début de l'étape 5) : sinon une OPA perdue ferait perdre un emplacement et laisserait le joueur au-dessus de sa limite de territoires.
- La tâche calcule le patrimoine à partir du **cash enregistré**, sans encaisser : encaisser tout le monde toutes les 10 min contournerait le plafond de 24 h des revenus hors ligne. Les revenus en attente comptent au prochain encaissement du joueur. Elle ne traite que les comptes **actifs** (les seuls classés). Un nouveau rang recalcule tout de suite la limite de territoires et envoie le message `rank_up`.
- Le skin du rang Tycoon attend la boutique (V2) ; en V1, chaque rang a son badge.

## 5.5 OPA (rachat hostile)

### Montants, figés au lancement

| | Formule | Village V_T = 30 000 | Annecy V_T = 3 000 000 |
|---|---|---|---|
| **Offre** (bloquée chez l'attaquant) | `P_OPA = plafond_100( 1,5 × V_T )` | 45 000 | 4 500 000 |
| **Coût de défense** | `D = plafond_100( 0,35 × V_T )` | 10 500 | 1 050 000 |
| **Indemnité d'échec** (attaquant → défenseur) | `i = plafond_100( 5 % × P_OPA )` | 2 300 | 225 000 |

### Les issues possibles

| Issue | Attaquant | Défenseur | Territoire |
|---|---|---|---|
| **Défendue** (le défenseur paie D dans les 24 h) | récupère `P_OPA − i` | paie `D`, reçoit `i` ; `F += D` (la défense augmente la valeur, donc la prochaine OPA coûtera plus cher) | reste au défenseur, **bouclier 72 h** |
| **Acceptée** (le défenseur vend tout de suite) | paie `P_OPA` | reçoit `P_OPA` | à l'attaquant avec ses bâtiments et chantiers, **bouclier 48 h** |
| **Expirée** sans réaction | paie `P_OPA` | reçoit `P_OPA` | idem |
| **Retirée** par l'attaquant | récupère `P_OPA − i` | reçoit `i` | rien ne change |
| *Annulée par le système* (défenseur libéré pour inactivité, compte banni) | récupère tout | — | — |

Formule : `montantsOpa` (balance.ts) ; les taux y sont en % entiers (150, 35, 5) : le calcul se fait en entiers, sans nombre à virgule.

En patrimoine, une OPA réussie coûte `0,5 × V_T` à l'attaquant et rapporte `0,5 × V_T` au défenseur : on paie une **prime** pour prendre une place rare (la limite de territoires rend chaque commune précieuse). Pour l'attaquant, l'intérêt est le revenu et le prestige de la commune ; pour le défenseur, garder une commune bien construite coûte de la trésorerie.

### Conditions pour lancer une OPA (sinon code d'erreur, voir [04-api.md](04-api.md))

- Le territoire a un propriétaire, qui n'est pas l'attaquant, et ce n'est **pas sa capitale**.
- Pas de **bouclier** actif (72 h après une défense, 48 h après une OPA réussie, 12 h après un achat).
- Le défenseur n'est plus en **protection débutant** (72 h) ; l'attaquant a un compte de **7 jours** minimum (anti-multi-comptes, `ANCIENNETE_ATTAQUANT_S` ; gardé à 7 jours au début de l'étape 4) et perd sa propre protection débutant s'il attaque.
- **Anti-acharnement** : 1 OPA sortante à la fois (2 au rang Magnat) ; un défenseur ne peut pas subir plus de 2 OPA en même temps ; même attaquant → même défenseur : 7 jours d'attente après un échec (OPA **défendue ou retirée**) ; impossible de viser un joueur dont le patrimoine est **inférieur à 25 %** du sien (`cibleTropPetite`).
- L'attaquant a une place libre (territoires + OPA en cours < `max_territories`) et le cash pour `P_OPA`.

## 5.6 Inactivité

- Activité = toute requête connectée (`last_active_at` mis à jour au plus toutes les 5 min).
- J+11 sans activité : notification « tes territoires seront libérés dans 3 jours ».
- **J+14** : chaque territoire est racheté par l'État pour `arrondi_100_inférieur( 50 % × (V0 + B) )` (`rachatInactivite` ; les fortifications ne comptent pas) (crédité au joueur, `inactivity_buyback`), ses bâtiments sont détruits, les OPA qui le visent sont annulées et remboursées, il redevient **libre au prix V0**. Le joueur passe `dormant` ; s'il revient (première requête connectée), il redevient `active`, garde son cash et repart. Ses revenus en attente (48 h au plus) lui sont versés avant le rachat.

## 5.7 Quêtes et tutoriel

- **Récompense d'une quête** : `max( cash_min ; arrondi_100( h × R_J ) )` (`recompenseQuete`) — `h` = 1 à 4 heures de revenu selon la difficulté (`reward_income_hours`), `R_J` = revenu par heure du joueur, figée au tirage. Elle reste utile du premier jour à la fin de partie.
- **Tirage** : chaque jour (heure de Paris), au premier appel, 1 quête facile + 1 moyenne + 1 difficile, tirées au hasard pondéré (`weight`) parmi celles dont le joueur remplit `min_territories`. Graine = `user_id + date` → même tirage si on recharge. S'il n'y a aucune quête possible pour une difficulté (un joueur sans commune n'a aucune quête moyenne), on tire une autre quête facile à la place.
- **Jour du jeu** : la date à Paris (`jourParis`, fuseau `Europe/Paris`, heure d'été comprise) ; les quêtes changent au prochain minuit à Paris (`prochainMinuitParis`). L'objectif est tiré entre `target_min` et `target_max` avec la même graine.
- **Ce qui compte** : « Repérage » et « Cap sur l'Outre-mer » comptent une même commune ou zone une seule fois par jour ; « Trésorier » ne compte que le clic sur « Encaisser » (`POST /me/collect`), pas l'encaissement automatique, et seulement s'il rapporte quelque chose, une fois par heure au plus (sinon trois clics de suite suffiraient) ; « Passer au bureau » se valide quand les quêtes du jour sont tirées. « Chef de chantier », « Grand chantier » et « Modernisation » comptent les chantiers **finis** : un chantier annulé est remboursé, il ne doit pas compter. Un chantier fini pendant l'absence du joueur ne fait avancer que des quêtes déjà tirées ce jour-là. Une récompense non réclamée reste réclamable après minuit.
- **Tutoriel** : 14 étapes, 10 000 ₮ et 5 💎 au total, versés à « Ton premier territoire », « Encaisse » et « Le classement national » (colonnes `reward_cash` et `reward_gems` de `tutorials`). Proposé une fois aux joueurs déjà inscrits, avec « Passer » ; seules les étapes faites sont récompensées. Une étape compte dans n'importe quel ordre tant que le tutoriel n'est ni fini ni passé ; après « Passer », plus rien ne compte. Ordre : bienvenue, carte, fiche, achat, construire, encaisser, quêtes, Outre-mer, OPA, classement (migration 007), puis saisons, communautés de communes, regrouper (migration 023, sans récompense), boutique (migration 025, sans récompense, compte quand la boutique s'ouvre). « Communautés » compte quand « Mes communes » s'ouvre, « Regrouper » au clic sur le bouton (ou « Suivant » si le joueur n'a pas 4 communes libres). Le 30/11/2026, les joueurs qui avaient fini ou passé le tutoriel le reprennent à ces 3 étapes (les 10 anciennes comptent comme faites, sans récompense) : c'est l'explication des nouveautés, sur les vrais boutons. Même chose à l'ouverture de la boutique (025) : reprise à la seule étape « La boutique ». « Construis » compte quand le premier chantier est fini (10 s) ; « Encaisse » compte au premier clic, même s'il rapporte 0 ₮ (le tutoriel arrive juste après l'achat).

## 5.8 Gemmes (monnaie premium) : règles anti pay-to-win

- On gagne quelques gemmes (tutoriel, quêtes difficiles). Boutique ouverte le 30/11/2026 (migration 025) : les 6 objets, prix de 002 inchangés. Ouverte sans annonce (026 retire celle de la 025), puis annoncée le 30/11 avec l'onglet « Boutique » (028, qui change aussi le texte du tuto). **Titres de maire** (027) : « Maire bâtisseur » 20 💎, « Roi du terroir » 30 💎, « Seigneur des ronds-points » 40 💎 ; décoratifs, affichés à côté du pseudo au classement et sur le profil public, un seul porté à la fois.
- V2 : les gemmes achètent du **confort ou du style**, jamais de la victoire : skins de marqueurs, 2ᵉ file de construction (aussi achetable en cash), boost +10 % pendant 24 h (plafond global +25 %), 1 emplacement de territoire (aussi achetable en cash, une seule fois).
- **Interdit** : payer une OPA ou une défense en gemmes, acheter un bouclier, finir un chantier contre des gemmes au-delà d'un petit plafond.
- **Boutique (serveur, 30/11/2026)** : prix et effets dans `shop_items` ; boutique fermée tant qu'aucun objet n'est en vente. **Un seul boost à la fois** (un 2ᵉ est refusé tant que le 1ᵉʳ court) : +10 % sur R_J pendant 24 h, multiplié comme un événement de l'équipe. 2ᵉ file et emplacement : une seule fois chacun, en gemmes ou en ₮. Les gemmes dépensées sont journalisées (`shop_purchase`).
- **Fête et accélération (30/11/2026)** : fête locale `FETE_PRIX_GEMMES` = 15 gemmes, `FETE_PCT` = +30 % sur le revenu de la commune (`FETE_PCT_HAUTE_SAISON` = +45 % si sa saison la fait monter), 24 h, une à la fois par commune, multipliée après la saison. Accélération d'un chantier : seulement s'il reste `ACCELERATION_MAX_S` = 2 h au plus, prix `⌈reste / 10 min⌉` gemmes (12 au plus).
- **Autres fêtes (30/11/2026, `FETES`, `pctFeteSorte`)**, toujours une fête à la fois par commune :
  - grande fête : 25 gemmes, la fête locale pendant 48 h ;
  - marché de Noël : 20 gemmes, 24 h, seulement la semaine d'hiver du jeu, `NOEL_PCT` = +35 % (`NOEL_PCT_MONTAGNE` = +50 % en montagne) ;
  - fête intercommunale : 45 gemmes, 24 h, `FETE_PCT_INTERCOMMUNALE` = +20 % sur chaque commune de la communauté (5.14), refusée si une fête a déjà lieu dans l'une d'elles.
- **Boost de 7 jours (030)** : 150 gemmes, +10 % pendant 7 jours. Un seul boost à la fois (24 h ou 7 jours), plafond `BOOST_MAX_PCT` inchangé.
- **5 titres de plus (030)** : « Baron du bocage » 20 💎, « Duc des départementales » 30 💎, « Marquis du marché » 30 💎, « Préfet de cœur » 40 💎, « Châtelain des rocades » 40 💎.
- **Blason du joueur (030)** : `BLASON_PRIX_GEMMES` = 40 gemmes la première fois, puis modifiable sans frais. Un écu : une forme (plein, coupé, parti, tranché, écartelé), deux couleurs, un dessin. Pur style : il s'affiche comme drapeau sur la fiche de mes communes, au classement et sur mon profil.
- **Gemmes en euros (01/12/2026, phase B, Stripe)** : 4 packs (`PACKS_GEMMES`, prix TTC) : 100 gemmes 1,99 €, 275 gemmes 4,99 €, 600 gemmes 9,99 €, 1 300 gemmes 19,99 €. Les gros packs donnent plus de gemmes par euro. Vente **fermée** tant que les clés Stripe ne sont pas posées sur le serveur ; à n'ouvrir qu'avec le cadre légal prêt (SIRET, CGV, TVA). Les gemmes achetées suivent les mêmes règles : style et confort, jamais la victoire.
- **Styles de commune (30/11/2026)** : 50 gemmes, pour toujours, un seul porté à la fois. Pur style : le contour de mes communes change pour tous (Tour Eiffel bronze, Phare breton blanc en tirets, Case créole verte en pointillés ; le fond garde ma couleur), le nom écrit sur la carte aussi. Bouclier et OPA gardent leur contour.
- **Prix et vente à chaud** : les prix de `shop_items` et leur mise en vente se changent dans le dashboard (Live config, section Boutique), sans redéployer. Couper un objet le retire tout de suite ; tout retirer ferme la boutique (fête et accélération comprises).

## 5.9 Premier jour d'un joueur (contrôle de cohérence)

| Étape | Cash |
|---|---|
| Inscription | 50 000 |
| Achète L'Abergement-Clémenciat (V0 = 21 800) | 28 200 |
| Récompense tutoriel « premier achat » | 33 200 |
| Construit une Résidence (4 430) | 28 770 |
| Récompense « encaisser » | 30 770 |
| 2 Résidences de plus (8 860) | 21 910 |
| Revenu : 218 + 3 × 295 = **1 103 ₮/h** (≈ 26 500 ₮/jour) | |

Il reste ~22 000 ₮ : un Commerce (8 120) et une 4ᵉ Résidence tout de suite, ou une 2ᵉ petite commune (médiane 10 200 ₮ sous 200 hab.). Avec les 7 emplacements remplis : ≈ 2 280 ₮/h, soit une 2ᵉ commune de village en moins d'une journée et une ville comme Pointe-à-Pitre en une à deux semaines avec 3 territoires. À ajuster après la bêta (étape 6), en changeant seulement `shared/src/balance.ts` et `building_types`.

## 5.10 Réglages à chaud (dashboard /admin)

Un admin change trois réglages sans redéployer, dans « Contrôle live » : **prix d'achat** d'une commune libre, **revenus** passifs, **coût des bâtiments**. Chacun est un % (100 = normal), entre 25 et 400 (÷ 4 à × 4).

- **Permanents** (`live_config`) : s'appliquent tout de suite, jusqu'au prochain changement.
- **Événements** (`game_events`) : un titre, trois %, un début (maintenant ou plus tard, au plus dans 90 jours) et une durée (1 h à 30 jours). Fin automatique, arrêt possible avant. Les joueurs les voient en haut de la carte.
- **Réglage effectif** = permanent × chaque événement en cours, arrondi au %, borné entre 10 et 1 000 % (`combinerPct`).

| Réglage | Où il joue | Formule |
|---|---|---|
| Prix | achat d'une commune libre (`POST /territories/:insee/buy`, `buyPrice` de la fiche) | `arrondi_100( V0 × prix / 100 )` (`prixAchat`) ; un prix forcé par un admin passe avant |
| Revenus | `R_J` (encaissement, `incomePerHour` de `/me`) | `arrondi( R_J × revenus / 100 )` ; les revenus d'un territoire (fiche) restent sans réglage |
| Bâtiments | construction et amélioration | `arrondi_10( C(L) × bâtiments / 100 )`, figé dans `works_cost` : l'annulation rend ce qui a été payé, la démolition 30 % de ce qui a été payé |

Pas touchés : la valeur d'un territoire (V_T), les OPA, la vente à l'État, les quêtes, la durée des chantiers.

**Jamais dans le passé** : un changement part de maintenant, un événement aussi. Les revenus non encaissés se calculent par morceaux, à chaque changement de réglage (§ 5.3) : un week-end « revenus × 2 » ne double que les heures du week-end, même si le joueur encaisse lundi. Formules : `combinerPct`, `ajuster`, `prixAchat` (balance.ts) ; calendrier : `backend/src/modules/reglages/calendrier.ts`.

## 5.11 Appels à projets de l'État

Un objectif **commun à tous les joueurs**, du lundi minuit au lundi suivant (heure de Paris : `semaineParis`, `prochainLundiParis`). Constantes dans `shared/src/balance.ts`.

- **Projet de la semaine** : la liste `APPELS_A_PROJETS` tourne dans l'ordre, une semaine après l'autre (`appelDeLaSemaine`) : jamais deux fois de suite, tous passent en 5 semaines.

| Code | Titre | Ce qui compte | Objectif |
|---|---|---|---|
| `plan_logement` | Plan Logement | chantier de Résidence fini | 6 |
| `france_services` | France Services | chantier d'Équipement public fini | 3 |
| `renovation_energetique` | Rénovation énergétique | amélioration finie (tous types) | 5 |
| `coeur_de_bourg` | Cœur de bourg | chantier de Commerce fini | 4 |
| `grands_travaux` | Grands travaux | chantier fini (tous types) | 10 |

- **Ce qui compte** : un chantier **fini** (construction ou amélioration), comme les quêtes (§ 5.7) : un chantier annulé est remboursé et ne compte pas. Pas d'usine ni de bureaux : il faut une grande commune. Pas d'achat de commune : acheter puis revendre à l'État ferait gagner la prime.
- **Prime** : `max( 15 000 ; arrondi_100( 12 × R_J ) )` ₮ (`primeProjet`, `PRIME_PROJET_CASH_MIN`, `PRIME_PROJET_HEURES`) et 10 💎 (`PRIME_PROJET_GEMMES`), figée et **versée tout de suite** quand l'objectif est atteint (pas de bouton), une fois par semaine. Avant, l'écran montre la prime au revenu du moment.
- Un chantier fini pendant l'absence du joueur compte à son retour (encaissement), dans la semaine de ce retour.

## 5.12 Saisons

Une année tient en **4 semaines** : une saison par semaine, du lundi minuit au lundi suivant (heure de Paris). Printemps, été, automne, hiver, puis on recommence (`saisonDeLaSemaine`). Constantes dans `shared/src/balance.ts`.

- **Profil d'une commune** (`territories.season_profile`) : `littoral`, `montagne` ou `rural`. Sans profil, la saison ne change rien. Rempli par la migration 018 (26/11/2026) :
  - **littoral** : communes de la loi Littoral (mer, estuaire, lac), liste officielle au code géographique 2022 (data.gouv.fr, DGALN) ;
  - **montagne** : communes de la loi montagne, même source ; une commune dans les deux listes reste littoral (Ajaccio, Nice, Annecy…) ;
  - **rural** : le reste, sous 100 habitants au km² ;
  - **sans profil** : les communes plus denses (villes, banlieues).
  - Sur les 34 963 communes : 1 174 littoral, 5 368 montagne, 21 104 rural, 7 317 sans profil.
- **Bonus et malus** (`BONUS_SAISON`, en % des revenus du territoire, `pctSaison`) :

| Profil | Printemps | Été | Automne | Hiver |
|---|---|---|---|---|
| Littoral | 0 | +50 % | 0 | −10 % |
| Montagne | 0 | 0 | 0 | +50 % |
| Rural | +20 % | 0 | +20 % | 0 |

- **Où ça joue** : `R_J` (encaissement, `incomePerHour` de `/me`, primes des quêtes et des appels à projets) : chaque `R_T` devient `arrondi( R_T × pct / 100 )` avant la somme. Hors ligne, le revenu change aussi à chaque minuit de Paris : le lundi (saison) et au début ou à la fin d'un aléa (§ 5.13) (calcul par morceaux, § 5.3). Comme les réglages à chaud (§ 5.10), le revenu affiché sur la fiche d'une commune reste sans saison.
- **Allumé le 30/11/2026** (`EFFETS_SAISONS_ACTIFS = true`, coupé du 26 au 30/11). Les joueurs voient le profil et l'effet du moment sur la fiche d'une commune, et la saison de la semaine (avec l'aléa) en tête des quêtes. La migration 020 l'a annoncé à chaque joueur (message `announcement`).
- **Couper en urgence**, sans nouvelle version : `FT_SAISONS=off` dans l'environnement du serveur, puis redémarrer (`SAISONS_ACTIVES`, `backend/src/modules/income/revenus.ts`) ; les revenus redeviennent normaux, la carte des quêtes reste affichée. Les tests tournent avec `FT_SAISONS=off` (`vitest.config.ts`) : ils lisent l'heure réelle.

## 5.13 Aléas climatiques

Couplés aux saisons (fiche « Événements aléatoires »). Constantes dans `shared/src/balance.ts` (`ALEAS_CLIMATIQUES`).

| Aléa | Saison | Qui gagne | Qui perd |
|---|---|---|---|
| Canicule | Été | littoral : +25 % | grandes villes (≥ 100 000 habitants) : −20 % |
| Vague de froid | Hiver | montagne : +25 % | toutes les autres communes : −5 % |

- **Quand** : une semaine d'été ou d'hiver a une chance sur deux (`ALEA_CHANCE`) d'avoir son aléa. Il dure 48 h (`ALEA_DUREE_JOURS`), de minuit à minuit (Paris), et commence entre lundi et samedi (`aleaDeLaSemaine`).
- **Tirage** : le « hasard » vient du numéro de la semaine. Pas de table ni de tâche planifiée, toujours le même résultat. Prévisible en lisant le code (dépôt public).
- **Calcul** : le bonus s'ajoute à celui de la saison. Exemple : littoral pendant une canicule, 100 + 50 + 25 = 175 %. Une commune prend la ligne de son profil d'abord. Une grande ville du littoral (Nice, Marseille) gagne donc pendant la canicule. Le jeu n'a pas de coûts d'entretien : la vague de froid les remplace par un petit malus de revenus.
- **Allumé avec les saisons** (même interrupteur, § 5.12). L'aléa se voit dans les quêtes dès le lundi de sa semaine, et dans le dashboard (vue d'ensemble). Le tirage ne donne aucun aléa avant la canicule de la semaine du 22/02/2027.

## 5.14 Communautés de communes

Un joueur regroupe **4 de ses communes qui se touchent** (`COMMUNES_PAR_COMMUNAUTE`) en une communauté de communes. Choix de l'utilisateur (30/11/2026). Le clan entre joueurs viendra plus tard, avec un autre système.

- **Effet** : les 4 communes prennent **2 places au lieu de 4** (`PLACES_RENDUES_COMMUNAUTE = 2`, `placesOccupees`). On peut acheter tant que places + OPA sortantes < `max_territories` (achat, OPA). Rien d'autre ne change : revenus, bâtiments, OPA sur une commune.
- **Se toucher** : un seul bloc, de voisine en voisine (`estUnBloc`), d'après `territory_neighbors` (migration 021, contours IGN : au moins 2 sommets de frontière en commun).
- **Nom** : « Communauté de communes de » + la commune la plus peuplée. Pas de nom libre.
- **Combien** : sans limite, 4 communes différentes chaque fois ; une commune n'est que dans une communauté.
- **Dissolution** : sur demande (les communes restent), ou dès qu'une commune change de propriétaire (OPA réussie, vente, rachat pour inactivité, suppression de compte, admin). Le joueur reçoit le message `community_dissolved`. S'il dépasse alors sa limite, il garde tout ; il ne peut juste plus acheter.
- **Équilibre** : plafond 12 places, donc 24 communes au plus avec 6 communautés (au lieu de 12). Avec 1 seule place par communauté, ce serait 48 communes (revenus × 4) : non retenu.
- **À l'écran** : « Mes communes » propose « Regrouper 4 communes voisines » dès 4 communes hors communauté (on coche, le bouton s'allume quand le bloc se tient) et « Dissoudre » (avec confirmation). Le compteur dit « 6 communes · 4 / 4 places ». Sur la carte, les communes d'une communauté ont un fond plus dense et la bulle donne son nom ; la fiche aussi. Annonce aux joueurs et 3 étapes de tutoriel (5.7) : migration 023.

## 5.15 Jumelages

Une de mes communes avec celle d'un **autre joueur** (jamais deux des miennes). Choix de l'utilisateur (30/11/2026), fiche « Jumelage entre communes ».

- **Effet** : un bonus de revenu pour chacune des deux communes, tant que le jumelage dure, **selon la distance** à vol d'oiseau entre leurs centres (`distanceKm`, `JUMELAGE_PALIERS`, `pctJumelage`) : **+10 %** à moins de 200 km, **+15 %** de 200 à 500 km, **+20 %** au-delà (outre-mer compris). Choix de l'utilisateur (30/11/2026) : aller loin rapporte plus. Le % est figé à la proposition. Il s'ajoute à la fête locale (5.8) : +30 % et +20 % donnent +50 %.
- **Créneaux** : **1 jumelage par commune au maximum** (`JUMELAGES_PAR_COMMUNE`), proposé ou actif, et rien ne permet d'en avoir plus (pas de bâtiment) : choix de l'utilisateur (30/11/2026). Un joueur a donc au plus autant de propositions en attente que de communes.
- **Proposition** : depuis la fiche de la commune d'un autre joueur, je choisis une de mes communes. Il reçoit un message ; sur la fiche de sa commune, il accepte ou refuse. Je peux retirer ma proposition.
- **Il tient à la commune** : si une des deux communes change de propriétaire (vente à l'État, OPA, inactivité, admin), le jumelage reste et l'autre garde son bonus. Le nouveau propriétaire reçoit un message : il le garde, ou le rompt sur la fiche. Une proposition en attente, elle, est annulée.
- **Rompre** : chacun des deux propriétaires peut rompre (deux appuis : « Rompre », puis « Oui, rompre ») ; l'autre est prévenu.
- **À l'écran** : en choisissant ma commune, je vois la distance et le bonus (« À 870 km : +20 % ») ; la fiche dit « Jumelée avec Brest (Bruno), à 870 km : +20 % de revenu ».

## 5.16 Parrainage

Choix de l'utilisateur (01/12/2026). Pas de lien de suivi `?ref=` (refusé le 28/11) : le filleul tape le pseudo de son parrain.

- **Choisir son parrain** : dans son profil, une seule fois, pendant `PARRAINAGE_DELAI_S` = 7 jours après l'inscription. Pas soi-même, pas son propre filleul, pas un compte banni ou effacé.
- **Récompense** : quand le filleul a `PARRAINAGE_COMMUNES` = 3 communes, `PARRAINAGE_GEMMES` = 50 gemmes pour lui et 50 pour son parrain, une seule fois (vendre puis racheter ne repaie pas). Les deux reçoivent un message.
- **Plafond** : `PARRAINAGE_MAX_FILLEULS` = 10 filleuls par parrain, soit 500 gemmes au plus. Les gemmes ne donnent que du style et du confort (5.8) : un tricheur à plusieurs comptes ne gagne pas de partie avec.
