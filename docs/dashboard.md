# Tableau de bord (M6)

Ce document explique **chaque indicateur et chaque graphique** du tableau de bord : ce qu'il compte, pour qui il est utile, et pourquoi ce type de graphique a été choisi.

- **Écran** : `/tableau-de-bord` (menu « Tableau de bord »).
- **Pour qui** : les **membres** (leurs projets et leurs propres heures) et les **super admins** (tous les projets et toute l'équipe). Les **collaborateurs** n'y ont pas accès.
- **Question à laquelle l'écran répond** : « Où en est le travail, qu'est-ce qui est urgent ou bloqué, et où part le temps de l'équipe ? » en moins de dix secondes.

## 1. D'où viennent les chiffres

Tous les chiffres sont **calculés par la base de données**, pas par le navigateur : la fonction SQL `get_dashboard(p_project_id)` (migration `20261218100000_tableau_de_bord.sql`) renvoie en un seul appel les 5 indicateurs et les 3 jeux de données des graphiques.

Cette fonction s'exécute **avec les droits de la personne connectée** (`security invoker`) : les règles d'accès (RLS) des étapes F2 et F5 s'appliquent toutes seules, sans règle supplémentaire à maintenir.

| Profil | Ce que les chiffres couvrent |
| --- | --- |
| Super admin | Tous les projets, tous les tickets, **toutes les heures de l'équipe** |
| Membre | Les tickets **de ses projets** uniquement, et **ses propres heures** (jamais celles des autres, même sur son projet) |
| Collaborateur | Aucun accès : la fonction refuse l'appel (« réservé aux membres et aux super admins »), le menu est masqué et l'adresse tapée à la main redirige vers l'accueil |
| Visiteur non connecté | Appel refusé par la base ; l'écran renvoie vers la connexion |

Si un membre demande les chiffres d'un projet qui n'est pas le sien (filtre), la base répond « projet introuvable » : elle ne révèle même pas que ce projet existe.

**Conventions de calcul** : les semaines vont du lundi au dimanche, à l'heure de Paris ; le « mois » est le mois civil en cours ; un ticket est **ouvert** tant que son statut n'est pas « Fait ».

## 2. Les 5 indicateurs

| Indicateur | Ce qu'il compte | Utile à | Pourquoi |
| --- | --- | --- | --- |
| **Tickets ouverts** | Tickets dont le statut est À faire, En cours ou Bloqué | Tout le monde | La charge de travail restante, d'un coup d'œil. |
| **Nouvelles demandes de la semaine** | Tickets venus du helpdesk créés depuis lundi | Membres qui répondent aux demandes ; super admins | Mesure le flux entrant : un pic annonce une semaine chargée. C'est l'indicateur qui bouge en direct quand un visiteur envoie une demande. |
| **Tickets urgents ouverts** | Priorité « urgente » et pas encore faits | Super admins, responsables de projet | Ce qui doit être traité en premier. Toujours à zéro dans une équipe sereine. |
| **Tickets bloqués** | Statut « Bloqué » | Super admins, responsables de projet | Les tickets qui n'avancent plus à cause d'une dépendance extérieure : c'est là qu'une personne doit intervenir. La carte est **rouge** quand le nombre est supérieur à zéro et **cliquable** : elle ouvre la page Tickets déjà filtrée sur « Bloqué » (et sur le projet choisi dans le filtre). |
| **Heures saisies ce mois-ci** | Somme des heures de la feuille de temps du mois civil (équipe pour une super admin, soi-même pour un membre) | Super admins (suivi de l'activité) ; membres (vérifier sa propre saisie) | Relie le pilotage des tickets au temps réellement passé. |

## 3. Les 3 graphiques

### 3.1 Tickets ouverts par projet — barres horizontales

- **Données** : pour chaque projet actif (même à zéro) et chaque projet archivé qui a encore des tickets ouverts, le nombre de tickets ouverts.
- **Utile à** : savoir quel projet est le plus chargé, donc où renforcer l'équipe.
- **Pourquoi des barres horizontales ?** On compare **des quantités entre des catégories** (les projets). Les barres sont le moyen le plus lisible pour comparer des longueurs ; l'orientation horizontale laisse la place aux **noms de projets, parfois longs**, sans les couper ni les faire pivoter. Les barres sont triées de la plus longue à la plus courte pour lire le classement sans effort. Un camembert aurait été plus difficile à comparer (angles) et inutilisable au-delà de quelques projets.

### 3.2 Heures par projet · mois en cours — barres horizontales

- **Données** : heures saisies ce mois-ci, par projet, avec une barre « Hors projet » (réunions, formations…).
- **Utile à** : voir où part le temps de l'équipe (super admin) ou où l'on a passé son propre temps (membre), et vérifier que la saisie est complète.
- **Pourquoi des barres horizontales ?** Même situation que ci-dessus : comparer des totaux par catégorie. La couleur est volontairement **différente** (bleu nuit) de celle des tickets (bleu action) : on ne confond pas « tickets » et « heures » d'un graphique à l'autre.

### 3.3 Tickets créés et résolus par semaine — deux courbes

- **Données** : sur les 8 dernières semaines (semaine en cours comprise), le nombre de tickets **créés** et le nombre de tickets **résolus** (passés en « Fait »).
- **Utile à** : savoir si l'équipe suit le rythme des demandes. Quand la courbe « résolus » reste sous la courbe « créés » plusieurs semaines de suite, le stock de tickets grossit ; quand elle la rejoint, l'équipe tient le rythme.
- **Pourquoi des courbes ?** On suit **une évolution dans le temps** : la courbe montre la tendance et permet de comparer deux séries sur la même échelle. Une barre par semaine aurait multiplié les formes (16 barres) et rendu la comparaison « créés / résolus » moins directe. Le nombre de semaines (8) est un bon compromis : assez pour voir une tendance, assez peu pour rester lisible sur mobile.

## 4. Filtre par projet

La liste déroulante en haut à droite recalcule **les 5 indicateurs et les 3 graphiques** pour un seul projet. Elle ne propose que les projets que la personne a le droit de voir. Le choix est repris dans le lien de la carte « Tickets bloqués ».

## 5. Mise à jour en temps réel

L'écran s'abonne (Supabase Realtime) aux changements des tickets et des heures. Chaque changement visible par la personne connectée déclenche un rechargement des chiffres (regroupé : au plus un rechargement toutes les 0,4 s). Démonstration : envoyer une demande depuis `/helpdesk` dans une fenêtre fait passer « Tickets ouverts » et « Nouvelles demandes de la semaine » à +1 dans l'autre fenêtre, **sans recharger la page**. Au retour sur l'onglet ou au retour du réseau, l'écran se recharge aussi, pour ne rien manquer.

## 6. Accessibilité des graphiques (WCAG AA)

Aucune bibliothèque de graphiques n'est utilisée : les graphiques sont dessinés par l'application, ce qui permet de maîtriser l'accessibilité.

- **Titres explicites** : chaque graphique a un titre (`h2`) et une phrase qui explique ce qu'il montre.
- **Résumé texte** pour les lecteurs d'écran : une phrase qui donne le total et toutes les valeurs (« Tickets ouverts par projet, 13 tickets au total : Kwark LMS, 8 ; GoodGrades, 5 »).
- **Tableau de données** : sous chaque graphique, « Afficher les données sous forme de tableau » donne exactement les mêmes valeurs en tableau (utile aussi à qui préfère les chiffres).
- **Valeurs lisibles sans souris** : la valeur est écrite au bout de chaque barre ; au **survol** comme au **clavier** (touche Tab), une info-bulle apparaît et le lecteur d'écran lit « Projet : valeur ». Sur les courbes, une zone par semaine est atteignable par Tab, et les flèches gauche/droite passent d'une semaine à l'autre.
- **Unités explicites** : chaque graphique en barres affiche une ligne d'unité (« Nombre de tickets ouverts », « Heures saisies (h) »), et la valeur est écrite à droite de chaque barre. Il n'y a plus d'axe gradué : la barre la plus longue occupe toute la largeur, les autres sont proportionnelles, et le chiffre écrit évite d'avoir à lire une échelle. Le graphique en courbes garde son axe (semaine, date du lundi).
- **Cartes cliquables** : chaque carte ouvre la liste filtrée correspondante (ouverts, demandes helpdesk de la semaine, urgents, bloqués) ou la feuille de temps.
- **Accords** : « 1 ticket ouvert », « 2 tickets ouverts » (singulier/pluriel gérés partout).
- **Pas de couleur seule** : les deux courbes se distinguent aussi par leur forme (trait plein et ronds pour « Créés », pointillés et carrés pour « Résolus »). La carte « bloqués » porte une icône et un texte en plus du rouge.
- **Contrastes** : couleurs du design system, toutes au-dessus de 3:1 pour les éléments graphiques et de 4,5:1 pour le texte (voir `docs/accessibilite.md`, section 4).
- **Focus visible** sur chaque barre et chaque semaine ; **états de chargement, vide et erreur** (avec « Réessayer ») pour chaque cas.

## 7. Tests

- **Base de données** : `supabase/tests/m6_tableau_de_bord.sql` (`npm run db:test`) vérifie les chiffres et l'isolation pour les 4 profils (dont : un membre ne voit pas les chiffres d'un projet qui n'est pas le sien, ni les heures des autres).
- **Navigateur** : `UX_ONLY=tableau-de-bord npm run test:ux` joue l'écran avec chaque profil, sur trois tailles d'écran, avec axe-core, au clavier, dans ses états (vide, chargement, erreur) et en temps réel dans deux fenêtres. Les chiffres affichés sont comparés à un calcul indépendant fait directement en base. Résultats : `docs/tests-ux.md`, section « Test ciblé M6 ».

## 8. Données de démonstration

`npm run seed:demo` remplit la base de données de démonstration (3 projets, 40 tickets sur 8 semaines, heures, commentaires, suggestions de l'IA) pour que les graphiques soient parlants ; `npm run seed:reset` efface tout ce qui a été créé par ce script. Voir le README.
