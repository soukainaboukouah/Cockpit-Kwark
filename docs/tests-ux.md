# Test UX/UI complet — rapport

Ce document est la preuve des tests d'interface de KBoard. Le test est un script Playwright
(`scripts/test-ux.mjs`) qui pilote un vrai navigateur (Chromium) sur la vraie base Supabase, avec des
comptes de test créés au début et **tous supprimés à la fin** (la base ne garde que les vrais comptes).

**Dernier passage complet (après le renommage KBoard, 16 décembre 2026) : 924/962 vérifications, 38 relevés.**
Un seul est un vrai défaut (corrigé, voir « Passage final KBoard »). Les 37 autres viennent de contrôles du
script devenus périmés après UX-1 à UX-3 (listes remplacées par le composant `Select`, tableau des tickets,
menu « ⋯ », bouton flottant « Signaler »). La référence à jour des écrans actuels est donc l'ensemble des
tests ciblés par lot (`npm run test:ux:lots`, lots A à H), tous « TOUT PASSE ». Le test complet n'a pas
été relancé une seconde fois en entier (25 à 50 minutes) avant le gel de 18 h. Avant les premières corrections,
le même test en relevait 43 en échec sur 724.

## Comment le relancer

```bash
npx playwright install chromium   # une seule fois
npm run test:ux
```

Il faut les variables `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` (le fichier `.env`), plus
`SUPABASE_PROJECT_REF` et `SUPABASE_ACCESS_TOKEN` (pour créer puis supprimer les comptes de test).
Durée : environ 25 minutes. Options : `UX_BASE_URL` (tester un site déjà en ligne), `UX_CAPTURES`
(dossier des captures), `UX_RESULTS` (résultats en JSON). Le script ne laisse jamais de compte de test,
même s'il plante (nettoyage d'urgence), et vérifie à la fin qu'il ne reste que les vrais comptes.

## Ce qui est vérifié

| Domaine | Détail |
| --- | --- |
| Parcours par rôle | Visiteur (helpdesk, connexion, mot de passe, mentions RGPD, pages protégées), collaborateur (helpdesk prérempli, Mes demandes, fiche en lecture seule, feuille de temps), membre (projets, backlog, Kanban, Tickets, fiche, tableau de bord), super admin (tout, plus Administration, Journal de l'IA, design system). Chaque page interdite renvoie bien vers la bonne page. |
| Saisie réelle | Frappe caractère par caractère avec accents (« Éducation numérique — évaluation »), titre de 60 caractères, titre de 90 caractères sans espace, description de 2000 caractères, e-mail de plus de 120 caractères. On contrôle que **tout le texte tapé arrive**, que le focus reste dans le champ et que la valeur est conservée. |
| Trois tailles | Ordinateur 1440 px, tablette 768 px, mobile 375 px : aucune barre de défilement horizontale sur la page, aucun élément hors de l'écran, aucun texte coupé sans « … », aucun bouton, lien ou champ qui en chevauche un autre. |
| Accessibilité | Analyse **axe-core** (WCAG 2 A/AA, 2.1 A/AA) sur chaque page, écran et fenêtre ouverte : zéro erreur critique ou sérieuse. Libellé sur chaque champ. Navigation complète au clavier : Tab, Maj+Tab, Entrée, Espace, flèches. Focus visible. **Échap** ferme les fenêtres et le focus revient sur le bouton qui l'a ouverte. Tab ne sort jamais d'une fenêtre ouverte. |
| Kanban | Glisser-déposer à la souris **et** au clavier (Espace pour saisir, flèche droite/gauche pour changer de colonne, Espace pour déposer) : le statut change dans la base. |
| États | Chargement (réponse réseau retardée), liste vide, erreur réseau (requête coupée, message en français et bouton « Réessayer »), formulaire invalide (message en français sous le champ concerné, relié au champ par `aria-describedby`). |
| Cohérence | Les 8 badges (4 statuts, 4 priorités) ont exactement les mêmes couleurs, rayons et typographie sur toutes les pages que dans la vitrine `/design-system` ; boutons principaux #3D57D9 + texte blanc ; contour des champs #8794AE. |
| Temps réel | La cloche d'une session connectée affiche la nouvelle demande envoyée par un visiteur dans une autre fenêtre, sans recharger. |

## Résultats par écran et par taille

Chaque case donne le nombre de vérifications réussies sur le total. « — » = écran non testé à cette taille
(les fenêtres et formulaires sont testés en saisie réelle sur ordinateur ; les fenêtres sont aussi
contrôlées sur tablette et mobile). La dernière colonne rappelle le nombre d'échecs que le même écran
affichait **avant** les corrections.

| Écran | Ordinateur 1440 | Tablette 768 | Mobile 375 | Échecs avant correction |
|---|---|---|---|---|
| design system | 4/4 ✅ | — | — | — |
| visiteur · helpdesk | 5/5 ✅ | 5/5 ✅ | 5/5 ✅ | — |
| visiteur · mentions RGPD | 5/5 ✅ | 5/5 ✅ | 5/5 ✅ | — |
| visiteur · connexion | 6/6 ✅ | 5/5 ✅ | 5/5 ✅ | — |
| visiteur · mot de passe oublié | 5/5 ✅ | 5/5 ✅ | 5/5 ✅ | — |
| visiteur · choix du mot de passe (lien invalide) | 5/5 ✅ | 5/5 ✅ | 5/5 ✅ | — |
| visiteur · page introuvable | 5/5 ✅ | 5/5 ✅ | 5/5 ✅ | — |
| visiteur · accès protégé | 1/1 ✅ | 1/1 ✅ | 1/1 ✅ | — |
| visiteur · helpdesk (formulaire invalide) | 3/3 ✅ | — | — | 1 |
| visiteur · helpdesk (saisie longue) | 4/4 ✅ | — | — | — |
| visiteur · helpdesk saisie longue | 5/5 ✅ | — | — | 1 |
| visiteur · helpdesk (envoi) | 1/1 ✅ | — | — | — |
| visiteur · helpdesk confirmation | 5/5 ✅ | — | — | — |
| visiteur · helpdesk (erreur réseau) | 1/1 ✅ | — | — | — |
| visiteur · connexion (identifiants faux) | 1/1 ✅ | — | — | — |
| visiteur · connexion (champs vides) | 1/1 ✅ | — | — | — |
| collaborateur · helpdesk | 5/5 ✅ | 5/5 ✅ | 5/5 ✅ | — |
| collaborateur · mes demandes | 6/6 ✅ | 6/6 ✅ | 6/6 ✅ | — |
| collaborateur · fiche de ma demande | 7/7 ✅ | 7/7 ✅ | 7/7 ✅ | — |
| collaborateur · feuille de temps | 5/5 ✅ | 5/5 ✅ | 5/5 ✅ | — |
| collaborateur · accès refusé | 2/2 ✅ | 2/2 ✅ | 2/2 ✅ | — |
| collaborateur · helpdesk prérempli | 1/1 ✅ | — | — | — |
| collaborateur · fiche en lecture seule | 2/2 ✅ | — | — | — |
| collaborateur · mes demandes (liste vide) | 5/5 ✅ | 5/5 ✅ | 5/5 ✅ | — |
| collaborateur · liste vide | 1/1 ✅ | 1/1 ✅ | 1/1 ✅ | — |
| membre · projets | 5/5 ✅ | 5/5 ✅ | 5/5 ✅ | — |
| membre · projet (backlog) | 11/11 ✅ | 11/11 ✅ | 11/11 ✅ | — |
| membre · projet (kanban) | 9/9 ✅ | 9/9 ✅ | 9/9 ✅ | 6 |
| membre · projet sans ticket | 5/5 ✅ | 5/5 ✅ | 5/5 ✅ | — |
| membre · tickets | 13/13 ✅ | 13/13 ✅ | 13/13 ✅ | — |
| membre · fiche ticket (titre de 60 caractères) | 7/7 ✅ | 7/7 ✅ | 7/7 ✅ | — |
| membre · fiche ticket (titre sans espace) | 7/7 ✅ | 7/7 ✅ | 7/7 ✅ | — |
| membre · fiche ticket helpdesk (e-mail très long) | 7/7 ✅ | 7/7 ✅ | 7/7 ✅ | 4 |
| membre · feuille de temps | 5/5 ✅ | 5/5 ✅ | 5/5 ✅ | — |
| membre · tableau de bord | 5/5 ✅ | 5/5 ✅ | 5/5 ✅ | — |
| membre · accès refusé | 2/2 ✅ | 2/2 ✅ | 2/2 ✅ | — |
| admin · projets | 6/6 ✅ | 5/5 ✅ | 5/5 ✅ | — |
| admin · tickets | 13/13 ✅ | 13/13 ✅ | 13/13 ✅ | — |
| admin · administration | 13/13 ✅ | 5/5 ✅ | 5/5 ✅ | 8 |
| admin · journal de l’IA | 5/5 ✅ | 5/5 ✅ | 5/5 ✅ | — |
| admin · design system | 13/13 ✅ | 13/13 ✅ | 13/13 ✅ | 3 |
| admin · fiche ticket | 15/15 ✅ | 7/7 ✅ | 7/7 ✅ | 1 |
| admin · nouveau projet | 15/15 ✅ | — | — | 8 |
| admin · nouveau projet (fenêtre ouverte) | 5/5 ✅ | — | — | 2 |
| admin · modifier projet | 2/2 ✅ | — | — | 2 |
| admin · modifier projet (fenêtre ouverte) | 5/5 ✅ | — | — | 2 |
| admin · archiver projet | 2/2 ✅ | — | — | — |
| admin · kanban | 3/3 ✅ | — | — | 1 |
| admin · nouveau ticket | 4/4 ✅ | — | — | 2 |
| admin · nouveau ticket (fenêtre ouverte) | 11/11 ✅ | — | — | — |
| admin · fiche ticket avec commentaire | 7/7 ✅ | — | — | — |
| admin · page Tickets (filtres) | 4/4 ✅ | — | — | — |
| admin · créer un utilisateur (fenêtre ouverte) | 5/5 ✅ | — | — | 1 |
| admin · modifier l’utilisateur (fenêtre ouverte) | 5/5 ✅ | — | — | — |
| membre · saisie des heures | 46/46 ✅ | 1/1 ✅ | 1/1 ✅ | — |
| membre · feuille de temps remplie | 5/5 ✅ | 5/5 ✅ | 5/5 ✅ | — |
| membre · ajouter une ligne (fenêtre ouverte) | 5/5 ✅ | 5/5 ✅ | 5/5 ✅ | — |
| membre · feuille de temps (erreur dans une case) | 5/5 ✅ | — | — | — |
| membre · feuille de temps (semaine vide) | 5/5 ✅ | — | — | — |
| membre · feuille de temps (erreur réseau) | 5/5 ✅ | — | — | — |
| collaborateur · saisie des heures | 5/5 ✅ | — | — | — |
| collaborateur · feuille de temps remplie | 5/5 ✅ | — | — | — |
| collaborateur · feuille de temps (vide) | 6/6 ✅ | 6/6 ✅ | 6/6 ✅ | — |
| membre · feuilles de l’équipe | 1/1 ✅ | — | — | — |
| admin · ma feuille de temps | 1/1 ✅ | — | — | — |
| admin · feuilles de l’équipe | 31/31 ✅ | 5/5 ✅ | 5/5 ✅ | — |
| admin · détail d’une personne (fenêtre ouverte) | 5/5 ✅ | 5/5 ✅ | 5/5 ✅ | — |
| menu latéral | — | 3/3 ✅ | 3/3 ✅ | — |
| membre · menu ouvert | — | 5/5 ✅ | 5/5 ✅ | — |
| membre · nouveau ticket (fenêtre) | — | 11/11 ✅ | 11/11 ✅ | — |
| fenêtres sur petit écran | — | 1/1 ✅ | 1/1 ✅ | — |
| états · chargement | 1/1 ✅ | — | — | — |
| états · erreur réseau | 3/3 ✅ | — | — | — |
| états · projet vide | 1/1 ✅ | — | — | — |
| cloche · temps réel | 2/2 ✅ | — | — | — |
| admin · cloche ouverte | 12/12 ✅ | — | — | 1 |

## Problèmes trouvés et corrections

Captures « avant » dans `docs/captures/avant/`, captures « après » (dernier passage du test) dans
`docs/captures/`. Le nom d'un fichier suit le modèle `rôle-écran-taille.jpg`.

### 1. Le champ perd le focus après chaque caractère (bug réel)

- **Constaté** : dans « Nouveau projet », taper « Éducation » donnait « UééÉé—é » ; même chose dans
  « Modifier le projet », « Nouveau ticket », « Créer un utilisateur ». Avant : `avant/admin-nouveau-projet-fen-tre-ouverte--ordinateur.jpg`.
- **Cause** : dans `Modal.tsx`, l'effet qui gère le focus dépendait de `onClose`. Tous les appelants passent une
  fonction recréée à chaque affichage, donc à chaque caractère tapé l'effet se réinitialisait : il rendait le focus au
  bouton d'ouverture, puis le redonnait à la fenêtre. Ce n'était ni un composant défini dans un autre, ni une clé
  qui change.
- **Correction** : l'effet ne dépend plus que de l'ouverture (`[open]`) ; `onClose` est lu via une référence. Le
  focus initial n'est donné que s'il n'est pas déjà dans la fenêtre (les champs `autoFocus` sont respectés). Ajout
  d'un piège à focus propre (Tab et Maj+Tab restent dans la fenêtre), du verrouillage du défilement de la page et du
  retour du focus à l'élément qui avait ouvert la fenêtre. Corrigé une seule fois, donc partout : projet, ticket,
  administration (la page publique `/helpdesk` n'utilise pas de fenêtre et n'était pas touchée, ce que le test confirme).
- **Vérifié** : la frappe est complète et le focus reste dans le champ dans les 6 fenêtres et formulaires testés.

### 2. La liste « Membres du projet » dépasse de la fenêtre (bug réel)

- **Constaté** : les lignes étaient plus larges que la fenêtre, l'e-mail n'était pas tronqué, 15 lignes dépassaient.
  Avant : `avant/admin-nouveau-projet-fen-tre-ouverte--ordinateur.jpg`, `avant/admin-modifier-projet-fen-tre-ouverte--ordinateur.jpg`.
- **Cause** : un `<fieldset>` a par défaut une largeur minimale égale à son contenu le plus long, ce qui l'élargit
  au-delà de la fenêtre. Premier correctif (lignes tronquées) insuffisant ; le test a révélé la vraie cause.
- **Correction** : `min-w-0` sur le `<fieldset>` (`ProjectFormModal`, `ProjectsField`), nom et e-mail empilés et tronqués
  avec « … » (le texte complet reste dans l'infobulle), badge de rôle aligné à droite, défilement vertical au-delà de
  224 px de hauteur.
- **Liste filtrée** : seuls les comptes au rôle « Membre » sont proposés (les membres existants d'un autre rôle sont
  conservés sans être affichés). Un champ « Rechercher une personne » apparaît quand la liste dépasse 8 personnes.
  À savoir : Steve est « collaborateur », il n'apparaît donc plus dans cette liste.

### 3. Pages qui débordent avec un titre ou un e-mail très long (bug réel)

- **Constaté** : Kanban à 1494 px sur un écran de 1440, 1314 px sur tablette, 967 px sur mobile ; fiche d'un ticket
  helpdesk avec un e-mail très long : 1140 px sur tablette, 1124 px sur mobile. Avant :
  `avant/membre-projet-kanban-*.jpg`, `avant/membre-fiche-ticket-helpdesk-e-mail-tr-s-long--*.jpg`, `avant/membre-fiche-ticket-titre-sans-espace--mobile.jpg`.
- **Cause** : un mot sans espace (titre, e-mail) ne se coupe pas, et les colonnes de la grille s'élargissaient avec lui.
- **Correction** : `overflow-wrap:anywhere` sur les titres, descriptions et e-mails (Kanban, fiche ticket, Mes demandes,
  suggestion IA), `min-w-0` sur les colonnes, grille de la fiche ticket en `minmax(0,1fr)`.
- **Vérifié** : plus de défilement horizontal, ni sur 1440, ni sur 768, ni sur 375 px.

### 4. Kanban au clavier : la carte ne changeait pas de colonne (bug réel)

- **Constaté** : Espace, flèche droite, Espace laissait le ticket « En cours ».
- **Cause** : dnd-kit déplace la carte de 25 px par appui sur une flèche, ce qui ne suffit pas à atteindre la colonne voisine.
- **Correction** : un calcul de coordonnées sur mesure (`KanbanBoard.tsx`) : flèche droite ou bas = colonne suivante,
  gauche ou haut = colonne précédente, dans l'ordre À faire, En cours, Bloqué, Fait.
- **Vérifié** : le statut change dans la base après le déplacement au clavier.

### 5. Vitrine `/design-system` : erreurs d'accessibilité (bug réel)

- **Constaté** : axe-core signalait `aria-valid-attr-value` (onglet pointant vers un `#tab-backlog` inexistant) et 5
  erreurs de contraste sur les pastilles de couleur. Avant : `avant/admin-design-system-ordinateur.jpg`.
- **Correction** : le composant `Tabs` n'ajoute `aria-controls` que pour l'onglet affiché et s'il a un panneau
  (`controls`), la démo n'en a pas ; la couleur du texte de chaque pastille est choisie d'après son contraste réel
  (blanc si ≥ 4,5:1, sinon navy).

### 6. Ajustements du test lui-même (faux positifs, pas des bugs de l'application)

Honnêteté sur le périmètre : certains échecs du premier passage venaient du **test**, pas de l'application. Ils ont été
corrigés dans le script, et chacun reste vérifié par une règle plus précise :

| Échec initial | Pourquoi c'était un faux positif | Règle conservée |
| --- | --- | --- |
| « Messages en français sous chaque champ » (helpdesk) | Le test cherchait le texte à côté du champ ; l'application le relie correctement par `aria-describedby` | Le message doit être celui du champ désigné par `aria-describedby` |
| « Texte coupé » sur les champs de saisie et le tableau d'administration | Un champ défile normalement, et le tableau défile dans son cadre | Le contrôle ignore les champs et les conteneurs qui défilent à l'horizontale |
| « Élément hors écran » sur un lien de carte projet | Le titre est tronqué par « … » : l'élément dépasse, mais son parent le rogne dans l'écran | Un élément rogné par un parent qui reste dans l'écran n'est pas hors écran |
| Chevauchement dans la cloche | La fenêtre de la cloche est volontairement posée par-dessus la page | Contrôle de chevauchement désactivé pour cette fenêtre flottante, les autres écrans le gardent |
| Description de « 2000 caractères » | Le texte généré n'en faisait que 1600 | Texte réellement porté à plus de 2000 caractères puis tronqué à 2000 |
| « Modifier l'utilisateur : saisie du nom » | Cette fenêtre n'a pas de champ « nom » (rôle et projets seulement) | On vérifie l'e-mail affiché, le piège à focus et l'accessibilité de la fenêtre |

### 7. Feuilles de temps (étape M5)

Les deux écrans de l'étape M5 sont testés avec les mêmes exigences (3 tailles, axe-core, clavier, états). Scénarios en plus :

| Écran | Ce qui est vérifié en saisie réelle |
| --- | --- |
| Ma feuille de temps | Ajout d'une ligne (projet, ticket, « Hors projet » avec libellé) ; un membre ne voit que SES projets, un collaborateur tous les projets actifs et seulement ses propres demandes comme tickets ; « 1,5 » et « 1h30 » enregistrés (90 minutes **relues en base**) ; « 0,3 », « abc », « 25 » refusés avec un message **sous la case** (relié par `aria-describedby`) ; vider une case supprime la saisie ; Entrée enregistre ; totaux par ligne, par jour et par semaine ; plafond de 24 h refusé par la base avec son message ; semaine précédente / suivante / « Cette semaine » ; copie des lignes de la semaine précédente **sans les heures**, sans doublon ; erreur réseau + « Réessayer » ; état vide. Sur tablette et mobile la grille défile dans son cadre, jamais la page. |
| Feuilles de l'équipe | Total = somme des heures en base ; lecture seule (aucun champ) ; filtres personne et projet (dont « Hors projet ») ; détail d'une personne au clic (ouverture au clavier, Échap, retour du focus) ; accès refusé aux membres et collaborateurs ; erreur réseau. |
| Export CSV | Le fichier téléchargé est relu : nom `feuilles-de-temps_<lundi>_au_<dimanche>.csv`, **BOM UTF-8** (EF BB BF), séparateur `;`, colonnes Personne, E-mail, Date, Projet, Ticket, Libellé, Durée (h), Commentaire, fins de ligne `\r\n`, durées à virgule décimale (« 1,5 »), même nombre de lignes et même somme d'heures que la base, commentaire contenant `;` et guillemets relu à l'identique, formule `=1+1` neutralisée par une apostrophe, et **filtres respectés** (personne, « Hors projet », personne + projet). |

Problèmes trouvés par ce test pendant l'étape M5 (tous corrigés) :

- **Accessibilité du tableau de l'équipe** : le bouton d'une personne avait un nom accessible (« Voir le détail de… ») qui ne contenait pas le texte affiché (règle `label-content-name-mismatch`). Le nom accessible commence maintenant par un texte masqué, suivi du texte visible.
- **Zone défilante du détail** : le tableau du détail d'une personne défilait à l'horizontale sans être atteignable au clavier (`scrollable-region-focusable`). Elle est maintenant une région nommée, avec `tabindex="0"`.
- **Libellé trop long** : la base a refusé un libellé de 91 caractères (limite 80, vérifiée par le test lui-même) ; le champ limite déjà la saisie à 80.

## Passage final (points 4 à 6 du plan « tout aujourd'hui »)

Passage complet de `npm run test:ux` après les corrections du tableau de bord (M9), l'inscription (M10) et la relance planifiée (M11) :
**985/991**. Les 6 échecs étaient tous dans le tableau de bord et venaient **du test, pas de l'application** :

| Échec | Cause | Correction |
|---|---|---|
| cartes (membre, ordinateur et mobile) | M9 accorde les libellés : « Ticket urgent ouvert » au singulier ; le test cherchait « Tickets urgents ouverts » | le test lit les cartes avec une expression qui accepte singulier et pluriel |
| filtre par projet, tablette | zone des toasts (toujours présente, `role="status"`) prise pour un chargement en cours ; une page d'erreur du proxy est aussi arrivée pendant ce passage | le test ignore la zone des toasts |
| courbes au clavier (2 contrôles) | « 0 créé » au singulier (M9) ; et le test lisait la zone des toasts au lieu de l'info-bulle | expression singulier/pluriel ; info-bulle ciblée |

Après correction, `UX_ONLY=tableau-de-bord npm run test:ux` : **90/90** (88 s au lieu de 494 s : le test attendait en vain la zone des toasts). Comptes de test supprimés
à la fin (il ne reste que les vrais comptes et les comptes de démonstration).

### Écrans récents vérifiés par des contrôles ciblés (hors `test:ux`)

Playwright dans un vrai navigateur, comptes de démonstration, 0 erreur JavaScript, axe-core 0 violation critique ou sérieuse, 768 px et 375 px sans débordement :

| Écran | Ce qui a été vérifié | Résultat |
|---|---|---|
| Tableau de bord corrigé (M9) | barres pleine largeur, 5 cartes cliquables vers la liste filtrée, accords singulier/pluriel | tout passe |
| `/inscription` (M10) | validation des champs, message clair hors domaine, succès simulé, déconnexion qui vide la session, pages protégées → connexion, session expirée → connexion | tout passe |
| Administration → Automatisations (M11) | tâche planifiée, « Lancer maintenant » (chemin complet cron → fonction → e-mail → journal), journal, refus 401 / 403 | tout passe |
| Liste des tickets (lot A) | 28 contrôles (`npm run test:ux:lots -- lotA`) | tout passe |

### Preuves de sécurité de l'inscription et des secrets

Inscription directe par l'API d'authentification, **inscription activée dans Supabase** (confirmation d'e-mail obligatoire, 8 caractères) :

| Adresse essayée | Résultat |
|---|---|
| `zz.intrus@gmail.com` | refusé (HTTP 500, « Seules les adresses @kwark.education peuvent avoir un compte Cockpit Kwark. ») |
| `zz.intrus@kwark.education.evil.com` | refusé, même message |
| `zz.intrus@sub.kwark.education` | refusé, même message |

Aucun compte créé (0 compte hors domaine, 0 compte `zz.%`). Le blocage est dans la base (déclencheur `on_auth_user_created` → `handle_new_user`), pas seulement dans la page.

Table `internal_secrets` (secret du cron) : RLS activée, **zéro politique**, droits réservés à `postgres` et `service_role`. Lecture tentée avec la clé publique : refusée (401, `permission denied`) ;
avec un compte connecté (membre) : refusée aussi, et l'appel de la fonction du cron est refusé (403).

## Passage final KBoard (test complet après le renommage)

Test complet lancé sur la base de production, comptes de test tous supprimés à la fin (il ne reste que
`soukaina.boukouah`, `steve.laroche` et les trois comptes `demo.*`) : **924/962, 38 problèmes relevés**.

| Cause | Nombre | Décision |
| --- | --- | --- |
| Vrai défaut : focus clavier invisible sur le lien du titre d'une carte projet (contour supprimé) | 1 | **Corrigé** (`ProjectsPage.tsx` : le contour s'affiche autour de la carte entière, `has-[a:focus-visible]`). Vérifié en tabulant : contour de 2 px. |
| Chevauchement avec le bouton flottant « Signaler » (fixe, en bas à droite, voulu) | ~16 | Contrôle adapté : le bouton flottant est ignoré. |
| Rayon des boutons attendu à 14 px alors que la charte UX-2 le fixe à 10 px | 1 | Contrôle adapté (10 px). |
| Contrôles périmés qui cherchent des `<option>` de listes natives, l'ancienne liste de tickets ou les boutons « Modifier / Archiver » d'un projet | ~20 | **Non corrigés** (hors bloquant) : à rafraîchir en V2. Les écrans correspondants sont couverts par les lots E, G et H. |

Après les deux ajustements du script, les lots E et G repassent « TOUT PASSE ».

## Test ciblé M6 : tableau de bord

Pour l'étape M6, seul l'écran nouveau (Tableau de bord) et l'écran modifié (page Tickets, filtres lus dans l'adresse) ont été testés,
avec `UX_ONLY=tableau-de-bord npm run test:ux` (le test complet, 910 vérifications, est relancé en fin de projet).
**Résultat : 90/90 vérifications réussies, en 81 secondes, comptes de test supprimés ensuite.**

| Écran et profil | Tailles | Ce qui est vérifié |
| --- | --- | --- |
| Visiteur sans compte | ordinateur | `/tableau-de-bord` renvoie vers la connexion |
| Collaborateur | ordinateur | entrée absente du menu ; adresse tapée à la main : redirection ; aucun chiffre à l'écran ; **appel direct de la base refusé** (« réservé aux membres et aux super admins ») |
| Membre (ses projets) | ordinateur, tablette, mobile | aucun débordement, texte coupé ni chevauchement ; axe-core sans erreur critique ni sérieuse ; **les 5 cartes égales à un calcul indépendant en base** (ses projets, ses heures) ; titres des 3 graphiques, résumés pour lecteurs d'écran, axes avec unités ; **aucun nom de projet qui n'est pas le sien** ; filtre limité à ses projets ; carte « bloqués » rouge et cliquable |
| Membre : filtre et lien | ordinateur | cartes recalculées pour un projet ; le lien « bloqués » garde le projet ; la page Tickets s'ouvre filtrée (statut « Bloqué », ce projet) avec le bon nombre de tickets ; **un projet qui n'est pas le sien est refusé par la base** (« introuvable ») |
| Membre : clavier | ordinateur | info-bulle au survol ; Tab atteint les barres, l'info-bulle donne la valeur, focus visible ; le tableau de données s'ouvre avec Entrée ; courbes : 8 zones, flèches gauche/droite, lecture « Semaine du … : n créés, n résolus » |
| Super admin | ordinateur, tablette, mobile | mise en page et axe-core ; **cartes égales aux chiffres de toute la base** ; filtre avec tous les projets |
| Membre sans projet | ordinateur | tout à zéro ; trois états vides expliqués ; axe-core |
| États | ordinateur | indicateur de chargement ; erreur réseau avec message en français et « Réessayer » qui recharge |
| Temps réel, deux fenêtres | ordinateur | une demande envoyée depuis `/helpdesk` fait passer « Tickets ouverts » et « Nouvelles demandes de la semaine » à +1 **sans recharger**, chez la super admin comme chez le membre du projet |

**Problèmes trouvés par ce test (corrigés avant le résultat ci-dessus)** :

- **Cartes** : les nombres n'étaient pas alignés quand un libellé tenait sur deux lignes ; hauteur minimale de la ligne de libellé.
- **Mobile** : « 63,75 h » passait sur deux lignes au bout d'une barre ; colonne des valeurs élargie et sans retour à la ligne.
- **Test lui-même** : l'attente de chargement attendait aussi la zone d'annonce invisible de la cloche (toujours présente) et perdait 15 secondes à chaque page ; elle ne regarde plus que les vrais indicateurs de chargement. Un sélecteur comptait aussi les légendes cachées des tableaux comme des résumés de graphiques.

Captures : `docs/captures/membre-tableau-de-bord-*.jpg`, `admin-tableau-de-bord-*.jpg`, états vide / chargement / erreur réseau, courbes avec focus clavier, temps réel.

## UX-1 — moins de clics (test ciblé `npm run test:ux:lots -- lotE`)

| Contrôle | Résultat |
| --- | --- |
| Un projet s'ouvre sur le Kanban ; la bascule Backlog / Kanban est mémorisée par personne | OK |
| Assignation en 1 clic : « M'assigner » puis « Me retirer » dans le backlog (souris **et clavier**), sur les cartes du Kanban, sur la carte de « Mon travail », dans la fiche ; chaque changement vérifié en base | OK |
| Carte du Kanban, ligne du backlog, ligne de la liste des tickets, carte projet : un clic n'importe où ouvre ; clic molette = nouvel onglet | OK |
| Fiche ouverte depuis un projet : adresse `/projets/{projet}/tickets/{n}`, fil d'Ariane « Projets › GoodGrades › #n », menus « Projets » et « GoodGrades » en surbrillance (pas « Tickets ») | OK |
| Précédent / suivant (« 1 / 2 ») ; retour par le fil d'Ariane = même vue (Kanban) et même filtre | OK |
| Depuis « Mon travail » : seule l'entrée « Mon travail » est en surbrillance (`aria-current` cohérent) | OK |
| Case « Assignés à moi » retirée de la liste des tickets | OK |
| Cartes projet : actions dans un menu « ⋯ » (membre : Modifier ; super admin : Archiver en dernier, garanti par `Menu`) | OK |
| axe-core (Kanban, Backlog, fiche) : 0 violation critique ou sérieuse ; 768 et 375 px : aucun débordement (Kanban, Backlog, fiche, projets) | OK |

**Problèmes trouvés par ce test (corrigés)** : la barre d'actions de la fiche débordait de 14 px à 768 px (elle peut maintenant passer à la ligne) ; `aria-current` de la barre latérale ne suivait pas la surbrillance imposée (lien dédié) ; la bascule du test effaçait la session (`localStorage.clear`).

Limite : le test **complet** (`npm run test:ux`) a été adapté (vue Backlog fixée dans les adresses de projet, nouveau panneau de feuille de temps) mais pas relancé : prévu en fin de projet. Le retour au défilement d'origine est implémenté (`useScrollRestore`) mais pas mesuré par le test.

## Mon profil (test ciblé `npm run test:ux:lots -- lotF`)

Comptes jetables `zz.profil` / `zz.admin` (supprimés à la fin ; on ne change jamais le mot de passe des comptes de démonstration).

| Contrôle | Résultat |
| --- | --- |
| La carte utilisateur du menu ouvre `/mon-profil` ; e-mail et rôle en lecture seule | OK |
| Identité : prénom et nom vides refusés (message sous le champ) ; accents et tiret ; intitulé coupé à 80 caractères ; prénom seul accepté ; nom affiché recalculé en base ; menu mis à jour sans recharger | OK |
| Avatar : même couleur dans le menu et sur la page | OK |
| Objectif d'heures : 1h07 (pas de 15 min), 70 h (max 60) et 0,5 h (min 1 h) refusés avec un message ; 30 h enregistré en base | OK |
| E-mails d'assignation et de relance décochés → enregistrés en base ; page d'arrivée « Tickets » respectée (`/` → `/tickets`) | OK |
| La feuille de temps (« sur 30 h ») et « Mon travail » (barre sur 30 h) utilisent l'objectif personnel | OK |
| Mot de passe : actuel incorrect, nouveau trop court (< 8), confirmation différente → messages sous les champs ; changement réel puis connexion avec le nouveau mot de passe | OK |
| « Se déconnecter de tous les appareils » : fenêtre de confirmation, Échap la ferme et le focus revient sur le bouton, la confirmation ramène à la connexion | OK |
| 1440 / 768 / 375 px : aucun débordement ; axe-core : 0 violation critique ou sérieuse ; focus clavier visible | OK |
| Collaborateur : page accessible, « Tickets » et « Projets » absents des pages d'arrivée, objectif 35 h par défaut | OK |
| Administration : un compte sans nom s'affiche avec le début de l'e-mail et le badge « Profil incomplet » | OK |

**Problèmes trouvés par ce test (corrigés)** : le nom accessible de la carte du menu (`aria-label`) ne contenait pas le texte visible (axe : `label-content-name-mismatch`) → texte masqué « ouvrir mon profil » à la place ; un prénom sans nom aurait effacé le nom affiché (fonction de synchronisation, corrigée par la migration additive `20261221190000_profil_noms_partiels.sql`, cas ajouté à `m15_mon_profil.sql`) ; la synthèse de la feuille de temps n'apparaît qu'avec au moins une ligne (le test en crée une).

## UX-2 — charte : listes, dates, boutons, largeur (test ciblé `npm run test:ux:lots -- lotG`)

| Vérifié | Résultat |
| --- | --- |
| Aucun `<select>` ni champ date natif sur les écrans migrés (fiche ticket, formulaire de ticket, filtres, tableau de bord, feuilles d'équipe, administration, profil, helpdesk) : liste de choix `Select` et `DatePicker` | OK |
| `Select` : ouverture souris et clavier (Entrée, flèches, Échap), pastille de couleur sur les statuts et priorités, le focus revient sur le bouton | OK |
| `DatePicker` : calendrier à la souris et au clavier (flèches, mois précédent / suivant), choix d'un jour, « Effacer » | OK |
| Boutons : principal 44 px, secondaire et filtres 36 px, actions de ligne 32 px ; rayon 10 px | OK |
| Dates : format « 16 déc. », la date complète et l'heure au survol (`title`) | OK |
| Largeur : 1 280 px maximum, centrée, vérifiée à 1 920 px sur 7 pages | OK |
| Suggestion de l'IA : repliée en une ligne une fois validée ou ignorée, « Voir le détail » / « Replier » | OK |
| Formulaire helpdesk (visiteur sans compte) : liste des projets avec invite « Choisissez un projet… » | OK |
| 768 et 375 px : aucun débordement ; axe-core : 0 violation critique ou sérieuse | OK |

**Problèmes trouvés par ce test (corrigés)** : après le choix d'un statut, le bouton se désactive pendant l'enregistrement et le focus clavier était perdu → `useRestoreFocus` rend le focus au bouton dès qu'il se réactive ; le test d'origine laissait le ticket en « Fait », donc absent du backlog → le test remet le statut « À faire » avant d'ouvrir le backlog. Les tests des lots C et F et le test complet ont été adaptés aux nouvelles listes de choix (`pickOption`, `pickDate` dans `scripts/ux-lots/lib.mjs`).

## Feuille de temps en trois vues (test ciblé `npm run test:ux:lots -- lotI`)

Lot I : 72 contrôles, **TOUT PASSE**, avec le compte de démonstration `demo.karim` (membre) sur une période vide (mars 2027) ;
toutes les saisies de test sont supprimées à la fin.

| Domaine | Ce qui est vérifié |
| --- | --- |
| Barre commune | Trois onglets ; vue et date dans l'adresse (complétées sans paramètre) ; précédent / Aujourd'hui (désactivé quand on y est) / suivant ; calendrier « Aller à une date » ; vue mémorisée par personne (retour sans paramètre = dernière vue) ; flèches du clavier sur les onglets, Entrée sur « Suivant ». |
| Vue Jour | État vide ; formulaire vide (libellé et durée signalés sous les champs) ; heure inexistante et durée hors pas de 15 min ; ajout avec heure de début et commentaire (vérifié en base) ; tri par heure de début ; total du jour et barre d'objectif ; refus à 24 h dépassées avec message en français ; modification préremplie ; suppression avec confirmation. |
| Vue Semaine | Colonnes « Projet / activité » et « Total » collées (`position: sticky`) ; case à plusieurs saisies = total + détail (liste, « Ajouter » repris de la ligne, détail rouvert avec 3 saisies) ; saisie dans une case vide enregistrée comme avant ; clic sur l'en-tête d'un jour = vue Jour. |
| Vue Mois | Total du mois et répartition par type ; état de chaque jour écrit (Complet / Partiel / Vide) ; clic sur un jour = vue Jour, sur « S10 » = vue Semaine, retour navigateur. |
| Export CSV | Période exacte : mois (`…_2027-03-01_au_2027-03-31.csv`), semaine, jour ; BOM, séparateur `;`, heure de début. |
| Accessibilité et écrans | 3 vues × 3 tailles (1440, 768, 375 px) : axe sans violation grave, pas de défilement horizontal de la page, aucune erreur JavaScript. |

Défaut trouvé et corrigé : les boutons « Précédent » / « Suivant » avaient un nom accessible (« Semaine précédente ») qui ne
reprenait pas le texte visible (axe `label-content-name-mismatch`, WCAG 2.5.3) ; le nom commence maintenant par le texte visible (« Précédent : semaine »).
Régressions contrôlées : lots C, D, F et G « TOUT PASSE », 15 suites SQL à 0 erreur (la suite M5 a été adaptée : deux saisies dans la même case sont désormais permises).

## UX-3 — backlog et « Signaler » (test ciblé `npm run test:ux:lots -- lotH`)

| Vérifié | Résultat |
| --- | --- |
| Backlog : colonnes Clé, Titre, Priorité, Statut, Assigné, Échéance, Temps passé / prévu, Mis à jour ; groupes En cours, À faire, Bloqué, Fait (replié), avec nombre de tickets (identique à la base) et heures prévues | OK |
| Temps passé sur prévu : « 2,5 h / 2 h » avec le dépassement écrit ; titre jamais tronqué ; échéance dépassée annoncée aux lecteurs d'écran | OK |
| Modification sur place (priorité, statut → le ticket change de groupe, échéance au calendrier, « M'assigner ») : chaque changement vérifié dans la base | OK |
| « + Créer un ticket » : titre puis Entrée crée le ticket dans le groupe, la ligne reste ouverte et vide, Échap la ferme et rend le focus, titre vide = message sous le champ | OK |
| Ordre de « À faire » : « Monter dans la liste », clavier (Espace, flèche haut, Espace) et glisser-déposer à la souris, ordre relu dans la base | OK |
| Actions groupées (2 tickets → priorité Urgente) ; sélection vidée ensuite | OK |
| Barre d'outils commune : pastille Priorité (adresse), filtre rapide par avatar (`aria-pressed`), « Effacer les filtres », ordre manuel suspendu pendant un filtre ; mêmes outils sur le Kanban | OK |
| Menu : plus de « Helpdesk » pour un membre ; le collaborateur le garde | OK |
| « Signaler » : bouton en bas à droite, page remplie automatiquement, description vide refusée sous le champ, ticket créé dans le projet interne au nom de la personne, page conservée, focus rendu, Échap ; un collaborateur peut aussi signaler | OK |
| 768 et 375 px : backlog sans débordement horizontal, « Signaler » entièrement visible, panneau sans débordement ; axe-core : 0 violation critique ou sérieuse | OK |

**Problèmes trouvés par ce test (corrigés)** : le champ de création rapide était désactivé pendant l'enregistrement, ce qui faisait perdre le focus (Échap ne le fermait plus) → il est maintenant en lecture seule pendant l'envoi ; les boutons-avatars du filtre rapide avaient un nom accessible sans rapport avec leur texte visible (axe : `label-content-name-mismatch`) → avatar masqué et texte « Tickets de … » réservé aux lecteurs d'écran ; les messages de confirmation (en bas à droite) cachaient le bouton « Signaler » pendant quelques secondes → ils s'affichent maintenant au-dessus du bouton ; le premier jet du test laissait des tickets de test en base quand une vérification échouait (les heures saisies empêchaient la suppression) → le nettoyage supprime d'abord les heures.

## Captures

- `docs/captures/` : une capture par écran et par taille, du dernier passage (état corrigé).
- `docs/captures/avant/` : les captures des problèmes avant correction (fenêtre « Nouveau projet » avec la liste qui déborde,
  Kanban à 3 tailles, fiche ticket avec e-mail très long, vitrine du design system, formulaire helpdesk à saisie longue).

## Limites connues

- Le test ne remplace pas un essai sur de vrais téléphones et sur Safari : il utilise Chromium.
- L'envoi réel d'e-mails (invitations, mot de passe oublié) n'est pas testé, il dépend du service d'e-mails.
- Le test complet ne couvre pas encore `/inscription`, Mon travail ni Automatisations (contrôlés à part, voir ci-dessus) : à intégrer dans la V2.
- Le test s'exécute en 25 à 50 minutes selon la charge du réseau : à relancer à chaque fin d'étape, et avant la soutenance.

## Gros volumes : « Mon travail » et Kanban des projets (test ciblé `npm run test:ux:lots -- lotJ`)

Lot J : **TOUT PASSE**, avec `demo.karim` (membre) et 30 tickets de test « En cours » (3 urgents, 1 avec échéance) + 4 tickets faits, tous supprimés à la fin (0 ticket `ZZ` restant).
- Cartes compactes : 5 cartes par colonne, compteur complet (tous les tickets), lien « + N autres » vers `/tickets?assigne=moi&statut=en_cours` (adresse vérifiée).
- Tri : l'ordre affiché est comparé à l'ordre calculé indépendamment sur les données de la base (urgente, échéance la plus proche, création la plus ancienne).
- Temps passé et action : masqués au repos, visibles au survol et au focus clavier de l'action.
- « Fait » repliée par défaut avec « N faits ces 14 derniers jours » ; états déplié et replié mémorisés après rechargement. Bascule Kanban / Liste mémorisée.
- Kanban de projet : colonne plus basse que la fenêtre, défilement interne, en-tête `sticky` toujours visible avec son compteur, hauteur du document ≤ fenêtre (ordinateur et tablette) ; glisser-déposer au clavier (Espace, flèche, Espace) et à la souris depuis une colonne défilée.
- Axe (aucune violation grave), pas de défilement horizontal de la page, aucune erreur JavaScript : 3 écrans × 3 tailles. Lots C, E, G, H relancés : tous passent.
- **Problème trouvé et corrigé pendant le test** : sur tablette (768 px) les colonnes se rangeaient en 2 × 2 et la page s'allongeait (1 515 px pour 1 024 px de fenêtre) ; elles restent maintenant sur une ligne avec défilement horizontal du tableau. « Me retirer » avait disparu des cartes compactes (lot E) : il est revenu dans la ligne révélée au survol.

## Types, story points, sous-tickets et liens (V2 lot 1, test ciblé `npm run test:ux:lots -- lotK`)

Lot K : **TOUT PASSE**. Lots A à J relancés : tous passent. Tableau de bord (`UX_ONLY=tableau-de-bord`) : 90/90. Socle : 81/81.
Test complet (`npm run test:ux`) relancé le 28 déc. 2026 : **1001/1001**. Il a trouvé deux vrais bugs, corrigés : la recherche
(liste des tickets, backlog, Kanban) perdait des lettres quand on tapait vite, et « Réessayer » affichait « Aucun projet » pendant
le rechargement. Les autres échecs venaient du test, resté sur d'anciens écrans. Il laisse 3 lignes en échec dans `email_logs` à chaque passage.

- Création : Epic depuis le backlog, Story avec points et Epic depuis la fenêtre, sous-tickets à la suite avec Entrée.
- Fiche : fil Epic › Story › sous-tâche, type et points en un clic ou au clavier, avancement « 1 sur 2 », statut d'un sous-ticket sur place.
- Liens : ajout, doublon refusé, relation inverse sur l'autre ticket, suppression puis « Annuler ».
- Règles : passer en sous-tâche demande un parent ; une Story qui a des sous-tâches ne peut pas devenir Epic (message clair).
- Corbeille : le parent emmène ses 2 sous-tâches (annoncé avant de confirmer) et les ramène.
- Collaborateur : type en lecture seule, ni points, ni sous-tickets, ni liens, ni Epic.
- Axe (fiche et backlog) : aucune violation grave. 1 440, 768 et 375 px : pas de débordement.

**Problèmes trouvés et corrigés** : « M'assigner » dépassait des cartes Kanban et de sa colonne du backlog ; les textes pour lecteurs d'écran des nouveaux badges allongeaient la page du Kanban ; le lot J renvoyait « réussi » même avec des échecs ; le test du tableau de bord cherchait encore des listes natives.

**Comptes utilisés** : le mot de passe des comptes `demo.*` n'était pas disponible dans cet environnement. Les tests ont été joués avec des copies jetables (`essai.*`, projets « Essai … »), supprimées à la fin. Chaque lot a maintenant son propre port ; pour en lancer plusieurs à la fois, il faut une copie du projet par lot.

## Sprints (V2 lot 2, test ciblé `npm run test:ux:lots -- lotL`)

Lot L : **TOUT PASSE**. Lots A à K relancés : tous passent. Test complet (28 déc. 2026) : **1022/1022**. Socle : 81/81. Tests SQL : 18 fichiers, 0 erreur.

- Sans sprint : message « Aucun sprint actif », bouton qui prépare le Sprint 1 dans le backlog.
- Backlog : passage dans un sprint par le menu, à la souris et en action groupée ; « Annuler » ; ordre dans le sprint au clavier.
- Démarrage : durée, dates calculées (fin un jour ouvré), objectif, avertissement pour les tickets non estimés.
- Tableau : sous-tâches dépliées dans la carte du parent (clavier compris), statut changé sur place, jamais de carte séparée ; « Bloqué par #… » ; chiffres inchangés par les filtres.
- Clôture : tickets non terminés vers le sprint suivant, rapport, suppression d'un sprint planifié (ses tickets reviennent au backlog).
- Un collaborateur et un membre d'un autre projet ne voient pas le rapport.
- Axe : aucune violation grave. 1 440, 768 et 375 px : pas de débordement.

**Corrigé grâce au test** : nom accessible du compteur de sous-tâches différent du texte visible. **Tests ajustés** : le badge « En cours » d'un sprint est vert (prototype), à ne pas confondre avec le statut bleu d'un ticket ; le lot G lisait la suggestion de l'IA avant la fin de son chargement.

Les lots qui ouvrent un sprint (E, H, J, K, L) utilisent le même projet : les lancer l'un après l'autre. Le test complet efface maintenant lui-même les lignes du journal d'e-mails qu'il a créées vers ses adresses fictives. Comptes jetables utilisés : `ux.*`, projets « UX … », supprimés à la fin.

## V2, lots 3 à 5 (tests ciblés `lotM`, `lotN`, `lotO`)

Test complet (28 déc. 2026) : **1023/1023**. Lots A à O : tous passent. Socle : 81/81. Contrastes : 75 couples dans chaque thème. Tests SQL : 21 fichiers, 0 erreur.

- **Lot M, mentions et pièces jointes** : ajout, aperçu et suppression d'un fichier ; types et tailles refusés ; mention au clavier ; notification qui ouvre le bon commentaire ; un collaborateur ne voit rien des notes internes.
- **Lot N, feuilles de temps** : soumettre avec un jour incomplet et un commentaire ; verrou dans les trois vues ; renvoi avec motif obligatoire, reçu sans recharger ; correction, nouvelle soumission, validation, réouverture ; propre semaine non validable ; pas d'accès pour un membre ou un collaborateur.
- **Lot O, thème sombre** : choix immédiat, gardé sur un autre appareil ; « Système » suit l'appareil ; pas d'éclair blanc au chargement ; échec réseau = retour au choix précédent ; axe sur les 17 écrans en sombre.

**Tests adaptés aux nouveaux écrans** : colonne « Sam · Dim », ligne « + Ajouter une ligne », « Validation des feuilles », « Ajouter la note », largeur du menu replié.

**Non joués** : l'envoi réel des e-mails de mention et la relance « Soumettre ma semaine » (fonctions déployées après les tests, le 29 déc. 2026) ; la partie connectée de `npm run audit:securite` (mot de passe des comptes de démonstration indisponible).
