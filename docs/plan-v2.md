# Plan KBoard V2 : état des lieux et décisions

Ce document garde la trace de l'analyse faite avant le lot 1 et des décisions prises. Il sert de référence pour les cinq lots : types et sous-tickets, sprints, mentions et pièces jointes, feuille de temps, thème sombre.

Règles de travail : une branche et une pull request par lot (GitHub uniquement), commits en français, `npm run db:backup` avant toute migration, migrations additives seulement, RLS et tests SQL par rôle sur chaque nouvelle table, aucune clé dans le code.

## 1. État du dépôt au départ

- `main` à jour, 29 migrations, 12 tables.
- Rien n'existe encore pour les sprints, les pièces jointes ni le thème sombre.
- `@dnd-kit/core` est déjà installé (glisser-déposer).
- La colonne `tickets.ticket_type` existe déjà (tâche, bug, évolution, support, autre) : elle entre en conflit avec les nouveaux types.
- Les droits sur `tickets` sont accordés colonne par colonne : chaque nouvelle colonne doit être ajoutée à `TICKET_COLUMNS` et recevoir ses droits.
- Les chiffres de production (nombre de tickets et d'heures) n'ont pas pu être relevés : le jeton Supabase de la session était refusé (erreur 401).

## 2. Tables, colonnes et règles d'accès par lot

Toutes les migrations sont additives. Tout nouveau lien vers un ticket ou un projet est indexé (le test d'audit m18 le vérifie). Chaque nouvelle fonction suit la règle de droits de M22 (pas d'exécution pour `anon`, contrôle de l'appelant). Les nouvelles tables rejoignent la publication Realtime.

### Lot 1 : types, story points, sous-tickets, liens

- `tickets` : `issue_type` (`epic`, `story`, `tache`, `bug`, `sous_tache`, défaut `tache`), `parent_id`, `story_points` (1, 2, 3, 5, 8, 13 ou vide).
- Un déclencheur impose la hiérarchie : une sous-tâche a toujours un parent (Story, Tâche ou Bug) ; une Epic n'a pas de parent ; Story, Tâche et Bug ont une Epic comme parent ou aucun ; une sous-tâche n'a pas d'enfant ; le parent est toujours dans le même projet.
- Table `ticket_links` : ticket source, ticket cible, type (`bloque`, `doublon`, `lie`, `cause`), auteur. Une seule ligne par lien ; l'inverse (« est bloqué par », « est causé par ») est calculé à l'affichage.
- RLS : les nouvelles colonnes suivent les règles actuelles des tickets. `ticket_links` : lecture si la personne peut lire les deux tickets ; création et suppression par l'équipe du projet et les super admins ; aucun accès pour les collaborateurs.

### Lot 2 : sprints

- Table `sprints` : projet, nom, objectif, statut (planifié, actif, terminé), dates, rapport enregistré à la clôture.
- `tickets.sprint_id`. Un index unique garantit un seul sprint actif par projet.
- Déclencheurs : une Epic ne va jamais dans un sprint ; une sous-tâche suit toujours le sprint de son parent.
- Tableau du sprint : les sous-tâches se déplient **depuis la carte de leur parent** (compteur « 2/3 », liste avec statut), sans jamais devenir des cartes séparées (demande de Soukaina, 28 déc. 2026).
- Fonctions `start_sprint`, `complete_sprint` et un total d'heures du sprint (total seulement, jamais les heures de chacun).
- RLS : lecture, création, démarrage et clôture par l'équipe du projet et les super admins ; rien pour les collaborateurs.

### Lot 3 : mentions, notifications, pièces jointes

- Table `comment_mentions`.
- Table `ticket_attachments` : fichier ou lien, taille, auteur, rattachement au ticket ou à un commentaire.
- Bucket Storage privé `ticket-attachments` : 10 Mo maximum, PDF, images, Word, Excel ; SVG refusés ; URL signées.
- Nouveaux types de notification : `mention`, `piece_jointe`. Colonne de profil `notify_mention_email`. Nouveau type d'e-mail `mention` dans `send-email`.
- RLS : mêmes règles que le ticket. Les pièces d'une note interne ne sont jamais lisibles par un collaborateur. Suppression par l'auteur et les super admins. Les règles du bucket (`storage.objects`) sont calquées sur celles du ticket.

### Lot 4 : feuille de temps

- Table `timesheet_weeks` : personne, lundi de la semaine, statut (brouillon, soumise, validée, à corriger), commentaires, valideur. Une semaine sans ligne est un brouillon.
- Un déclencheur verrouille les saisies d'une semaine soumise ou validée. Il laisse passer les opérations automatiques (suppression définitive d'un ticket, suppression d'un compte).
- Fonctions `submit_timesheet_week`, `review_timesheet_week`, `reopen_timesheet_week`.
- `late_timesheet_people` ne vise plus que les semaines non soumises.
- RLS : chacun soumet sa propre semaine ; seuls les super admins valident, demandent une correction ou rouvrent. Ils ne modifient jamais les heures des autres (le statut est dans une table séparée).

### Lot 5 : thème sombre

- `profiles.theme` (clair, sombre, système), défaut « clair ».
- Valeurs sombres des tokens dans `src/index.css`. Un petit fichier chargé avant l'application évite le flash de thème (la politique de sécurité interdit les scripts en ligne).
- RLS : la personne seule modifie son thème, comme les autres champs de « Mon profil ».

## 3. Migration des données existantes

- **Tickets** : `issue_type` a pour défaut `tache` ; aucune ligne n'est mise à jour, donc les dates de mise à jour et l'historique restent intacts. Points, parent et sprint restent vides. Aucun sprint n'est créé : tous les tickets vont au backlog.
- **Correspondance des anciens types** (décision 1) : « bug » → Bug, « évolution » → Story, tout le reste → Tâche. Comme cette correspondance modifie des lignes, elle sera faite dans la migration en suspendant les déclencheurs de `tickets`, pour ne pas changer les dates de mise à jour ni écrire d'historique parasite.
- **Heures** : aucune ligne modifiée. `timesheet_weeks` démarre vide ; toutes les semaines passées apparaissent en « Brouillon » tant que personne ne les soumet.
- **Contraintes élargies** : les types de notification et les types d'événement de l'historique des tickets sont élargis (même procédé qu'aux lots M7 et M11). Aucune ligne existante n'est refusée.

## 4. Risques et parades

| Risque | Parade |
| --- | --- |
| E-mails vers les collègues : Resend n'a pas de domaine vérifié et ne livre qu'au propriétaire du compte. Les e-mails de mention, d'assignation et de relance n'atteignent pas l'équipe. | Les notifications dans KBoard fonctionnent. La vérification du domaine chez Resend est prise en charge par Soukaina, avant la mise en service de début janvier. |
| Le verrou des feuilles de temps bloquerait la suppression définitive d'un ticket (qui modifie des lignes d'heures) ou la suppression d'un compte. | Le déclencheur ne s'applique pas aux opérations déclenchées en cascade par une clé étrangère (profondeur de déclencheur supérieure à 1). Tests SQL dédiés. |
| Supprimer une ligne en base ne supprime pas le fichier dans Storage. | Le fichier et sa ligne sont supprimés ensemble ; une fonction de nettoyage traite les fichiers orphelins (corbeille, suppression définitive). |
| Images venant de Supabase bloquées par la politique de sécurité du navigateur ; fichiers dangereux. | `img-src` autorise l'hôte Supabase dans `vercel.json` ; SVG refusés ; types de fichiers et taille limités par le bucket. |
| Pas d'antivirus sur les fichiers déposés. | Limite connue, notée dans `docs/securite-secrets.md`. |
| Un projet sans sprint actif n'aurait plus de tableau. | Onglet « Sprint actif » avec « Aucun sprint actif » et un bouton « Démarrer un sprint » ; le Backlog reste toujours accessible. |
| Les Epics fausseraient les compteurs et les cartes. | Epics exclues des cartes du Kanban et des compteurs du tableau de bord ; avancement calculé sur leurs enfants. |
| Les collaborateurs liraient `issue_type`, `story_points` et `sprint_id` de leurs propres demandes (droits par colonne). | Accepté : information peu sensible. Les colonnes `ai_*` restent illisibles. |
| Calendrier serré (mise en service début janvier). | Ordre des lots conservé ; le lot 5 (le plus transversal) vient en dernier. |

## 5. Décisions de Soukaina (réponses aux 12 questions, telles quelles)

1. Types existants : ok pour une nouvelle colonne en gardant l'ancienne pour l'historique. Correspondance : « bug » → Bug, « évolution » → Story, tout le reste → Tâche.
2. Projet sans sprint actif : ok pour « Aucun sprint actif » avec un bouton « Démarrer un sprint ». Le Backlog reste toujours accessible.
3. Liens entre projets : ok, seulement si la personne peut lire les deux tickets. Une ligne par lien, l'inverse calculé à l'affichage.
4. Epics : ok, exclues des cartes du Kanban et des compteurs du tableau de bord, avec un avancement calculé sur leurs enfants.
5. Corbeille : ok. Un parent à la corbeille y emmène ses sous-tâches ; les enfants d'une Epic sont détachés, pas supprimés.
6. Mentions : ok, seulement dans les notes internes.
7. Pièces jointes : ok. Les collaborateurs peuvent en ajouter sur leurs propres demandes, pas les visiteurs du helpdesk public.
8. Validation de sa propre semaine : interdite en général. Exception : s'il n'y a qu'un seul super admin, il peut valider sa semaine, avec une trace dans l'historique.
9. Semaines passées : ok, modifiables, sans validation automatique.
10. Relance du vendredi : oui, c'est voulu. On relance toute personne qui n'a pas soumis sa semaine, même à 35 h. Adapte le texte de l'e-mail en conséquence (« pensez à soumettre votre semaine »).
11. Thème par défaut : « Clair » pour tout le monde.
12. Dépôts : GitHub uniquement, pas de GitLab.

Pour les risques : ok pour les parades (verrou des feuilles de temps compatible avec la suppression définitive, suppression du fichier Storage avec sa ligne et nettoyage des orphelins, SVG refusés, images Supabase autorisées dans `vercel.json`). L'absence d'antivirus est notée dans `docs/securite-secrets.md` comme limite connue. Soukaina s'occupe de faire vérifier le domaine chez Resend.

## 6. Prototype validé

Les captures du prototype (tableau du sprint, démarrer et terminer un sprint, backlog, fiche ticket, feuille de temps, validation des feuilles, thème sombre) font référence pour la mise en page et les libellés : à respecter avec le design system existant (page `/design-system`, contrastes AA, navigation clavier).

## 7. Point de reprise

- **Lot 1 : en ligne** (fusionné le 28 déc. 2026). Migration `20261228100000_types_sous_tickets_liens.sql` appliquée.
- **Lots 2 à 5 : développés et testés** (28 déc. 2026), ensemble dans la même pull request, à la demande de Soukaina. Migrations appliquées : `20261229100000_sprints.sql`, `20261230100000_mentions_pieces_jointes.sql`, `20261230110000_personnes_mentionnables.sql`, `20261230200000_validation_feuilles.sql`, `20261230220000_theme.sql`.
- **À faire à la mise en ligne** : déployer les Edge Functions `send-email`, `cleanup-attachments` et `timesheet-reminders` (`npm run functions:deploy`).
- **Écarts assumés avec le prototype** : on ne mentionne pas un collaborateur (il ne lit pas les notes internes, décision 6) ; le tableau de bord et l'export CSV comptent toutes les heures saisies, pas seulement les semaines validées (sinon l'historique, jamais soumis, disparaîtrait).
