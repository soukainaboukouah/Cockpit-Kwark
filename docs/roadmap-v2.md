# Feuille de route V2

Résumé des cinq lots du cahier « Évolutions de KBoard ». Ce qui est livré **sort** de cette liste (la colonne « Déjà livré » dit ce qui existe en version simplifiée).
Mise à jour : 16 décembre 2026.

## Ce qui est déjà livré (version initiale ou simplifiée)

| Sujet | Livré |
| --- | --- |
| Page « Mon travail » (lot 4) | Cartes cliquables, mini-Kanban de MES tickets (cartes compactes, tri urgente / échéance / création, 5 par colonne + « + N autres », « Fait » repliée, bascule Kanban / Liste), « À traiter », histogramme des heures. Sans statut « En attente », sans Ctrl K. |
| E-mails | Accusé de réception, réponse au demandeur depuis la fiche ticket, assignation (Resend + adaptateur). |
| Tableau de bord (§5.1, partiel) | Barres pleine largeur, cartes cliquables, accords. Pas encore : répartition par type d'activité, remplissage des feuilles, cartes « Helpdesk et IA », comparaison avec la période précédente. |
| Liste des tickets (lot 1, hors corbeille) | Vues avec compteurs (et vues personnelles), filtres / tri / page dans l'adresse, statut et assigné modifiables sur place, « + M'assigner », menu « ⋯ », actions groupées, pagination. |
| Feuille de temps (lot 3, simplifié) | 11 types d'activité (dont « Veille », palette fixe en tokens), client, lieu et facturable portés par les lignes de `time_entries` (colonnes ajoutées, aucune nouvelle table) ; panneau latéral « Ajouter une ligne » ; 3 cartes de synthèse (total sur 35 h, répartition qui filtre la grille, facturable). Sans soumission, sans validation, sans verrou. **Trois vues** (Jour, Semaine, Mois) avec barre commune, heure de début facultative, plusieurs saisies par case, export CSV de la période affichée. |
| Moins de clics (UX-1) | Assignation en un clic partout (M'assigner / Me retirer), cartes et lignes entièrement cliquables (clic molette = nouvel onglet), menu « ⋯ » des cartes projet, Kanban par défaut avec vue mémorisée, fiche ticket sous `/projets/{projet}/tickets/{n}` avec fil d'Ariane, précédent / suivant et retour à la vue quittée. |
| Charte (UX-2) | Listes de choix et calendrier du design system à la place des champs natifs, trois hauteurs de bouton (44 / 36 / 32 px), rayon 10 px, dates « 16 déc. » avec la date complète au survol, largeur unique de 1 280 px, suggestion de l'IA repliée une fois traitée. |
| Backlog façon Jira et « Signaler » (UX-3) | Tableau groupé par statut (compteurs, heures prévues), colonnes avec modification sur place (priorité, statut, assigné, échéance), temps passé sur prévu, ordre de « À faire » au glisser-déposer ou « Monter / Descendre », création rapide « + Créer un ticket » par groupe, actions groupées ; barre d'outils commune au Kanban et au backlog (recherche, pastilles assigné / priorité / type / origine, filtre rapide par avatar, tout dans l'adresse) ; bouton flottant « Signaler » (retours dans le projet interne « KBoard · Retours plateforme », visible des super admins) ; « Helpdesk » retiré du menu des membres et super admins. Pas encore : tickets enfants, rang entre groupes par glisser-déposer. |
| Mon profil (lot 5, partiel) | Page `/mon-profil` ouverte depuis la carte du menu : prénom, nom, poste, objectif d'heures (35 h par défaut, utilisé par la feuille de temps, « Mon travail » et la relance du vendredi), e-mails d'assignation et de relance, page d'arrivée, changement de mot de passe (ancien demandé), déconnexion de tous les appareils ; avatar coloré stable ; badge « Profil incomplet » dans l'Administration. Sans photo. |
| Relance des feuilles de temps | Tâche planifiée du vendredi 16 h + journal des automatisations. |
| Inscription | Libre-service `@kwark.education` avec confirmation par e-mail. |

## Lot 0 — Migration préalable

- Passer à **5 statuts** (ajout de « En attente »), avec reprise des tickets existants ; dans « Mon travail », un ticket bloqué reste dans « En cours » avec un badge rouge.
- Tables de référence (types de ticket, types d'activité) avec palette de couleurs fixe.

## Lot 1 — Liste des tickets et corbeille (livrés)

- Vues personnelles partagées entre appareils (aujourd'hui enregistrées dans le navigateur de chaque personne).
- Corbeille : restent à faire la suppression de projets entiers et l'envoi groupé en corbeille (aujourd'hui un ticket à la fois).

## Lot 2 — Fiche ticket (barre d'actions, onglets, type / échéance / estimation : livrés)

- Reste à faire : historique des changements de projet, types de ticket modifiables par une super admin (aujourd'hui une liste fixe : tâche, bug, évolution, support, autre), alerte d'échéance (notification J-1).
- Plus tard : pièces jointes (types autorisés, bucket privé, URL signées), étiquettes communes, sprint.

## Lot 3 — Feuille de temps libre

- Reste à faire : types d'activité dans une **table** modifiable par une super admin (aujourd'hui une liste fixe de 11 types contrôlée par la base), **favoris** du panneau « Ajouter une ligne » (demande une table), libellé conservé aussi sur une ligne avec projet (la base l'efface aujourd'hui), colonnes type / client / lieu / facturable dans l'export CSV des feuilles de l'équipe.
- Plus tard : **soumission et validation hebdomadaires** (semaine validée / refusée + notifications), **verrou à 15 jours**, déblocage de 7 jours sur demande.

## Lot 4 — Mon travail (suite)

- Statut « En attente », échéances, tickets bloqués avec demande de déblocage.

## Lot 5 — Tableau de bord, sprints et confort

- **Tableau de bord** : temps par type d'activité, remplissage des feuilles (barre sur 35 h + attendu à date + « Relancer les en retard »), cartes « Helpdesk et IA », comparaison avec la période précédente, médianes calculées côté base (vues / fonctions filtrables par période, projet, personne).
- **Sprints** par projet (démarrer, clôturer avec report) ; le Backlog est déjà découpé en groupes par statut (UX-3).
- **Palette de commandes** `Ctrl/Cmd + K`, raccourcis clavier sur la fiche ticket.
- **Notifications** étendues (mention, changement de statut, échéance à J-1, demande de déblocage, semaine validée ou refusée) ; les préférences d'e-mail d'assignation et de relance existent déjà dans « Mon profil », pas encore celles des autres types ni les photos de profil.
- Administration : confirmation avant d'archiver un projet.

## Idées pour la suite

- **Import des réunions Outlook dans la feuille de temps via Microsoft Graph** : lecture seule, consentement administrateur Kwark, réunions proposées en suggestions validées par la personne, seuls titre / date / durée conservés.
- **Nouveau logo KBoard** (l'application a changé de nom ; le logo actuel est conservé pour l'instant).

## Hors périmètre pour l'instant

- Import des réunions Outlook dans la feuille de temps (colonnes `source` / `external_id` à prévoir sans migration lourde).
- Vue « Avancement » pour la direction (météo par projet, risques, résumé hebdomadaire, export PDF). Les vues SQL du tableau de bord seront conçues pour être réutilisables.

## Environnement de recette (staging)

Un second projet Supabase (« staging ») relié aux déploiements d'aperçu de Vercel est souhaitable avant de grossir : chaque migration y passerait avant la production.
Non réalisé à ce stade (la production sert aux démonstrations ; `npm run db:backup` précède chaque migration).
