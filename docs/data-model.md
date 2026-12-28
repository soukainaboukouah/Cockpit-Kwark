# Modèle de données

Schéma complet et à jour : [`schema.dbml`](schema.dbml) (généré à partir de la base réelle par `npm run docs:schema`, à importer dans
[dbdiagram.io](https://dbdiagram.io) → Import → DBML pour obtenir le diagramme). Toute modification passe par une migration SQL
versionnée dans `supabase/migrations/`, appliquée avec `npm run db:push` **après** `npm run db:backup`.

Principes : **RLS activée sur toutes les tables**, aucune règle d'accès dans le code de l'interface seulement (l'interface masque, la base refuse).
Les comptes (e-mail, mot de passe) sont dans le schéma `auth` de Supabase ; `profiles.id` = `auth.users.id`.

## Tables

| Table | Rôle | Relations principales |
| --- | --- | --- |
| `profiles` | Une ligne par compte : nom, e-mail, **rôle** (`user_role`). Créée par le trigger `handle_new_user`. Depuis « Mon profil » : `first_name`, `last_name`, `job_title`, `weekly_target_minutes` (35 h par défaut, pas de 15 min), `notify_assignment_email`, `notify_reminder_email`, `landing_page` ; seule la personne elle-même les modifie (trigger `profiles_a_personal_fields_guard`), `full_name` suit prénom + nom (`profiles_b_names_sync`). | `id` → `auth.users` |
| `projects` | Projets (statut `actif` / `archive`, jamais supprimés). `is_system` : projet interne « KBoard · Retours plateforme » (retours du bouton « Signaler »), absent du helpdesk public et des feuilles de temps. | `created_by` → `profiles` |
| `project_members` | Qui travaille sur quel projet. | → `projects`, → `profiles` |
| `tickets` | Demandes et tâches. Numéro lisible `ticket_number` (à partir de 1001), statut, priorité, source (`interne` / `helpdesk`), assigné, demandeur, suggestion de l'IA (`ai_*`), catégorie validée, preuve de consentement RGPD, `position` (ordre choisi à la main dans un bloc du backlog, vide = tri par priorité puis date). | → `projects`, `assignee_id` / `requester_id` → `profiles` |
| `sprints` | Sprints d'un projet : nom, objectif, statut (`planifie`, `actif`, `termine`), dates, `report` (photo à la clôture). `tickets.sprint_id` vide = backlog. | → `projects`, `created_by` → `profiles` |
| `ticket_links` | Liens entre deux tickets (bloque, doublon, lié, cause), une ligne par lien. | `source_id` / `target_id` → `tickets`, `created_by` → `profiles` |
| `ticket_comments` | Fil de discussion : `visibility` (`public` / `interne`), trace d'e-mail (`email_status`, `emailed_to`). | → `tickets`, `author_id` → `profiles` |
| `ticket_events` | Historique des changements d'un ticket (statut, priorité, assigné, type, échéance, estimation, catégorie, titre), écrit par un trigger. | → `tickets`, `actor_id` → `profiles` |
| `ticket_attachments` | Fichiers et liens joints à un ticket ou à un commentaire (nom, type, taille relus côté serveur). Fichier dans le bucket privé `ticket-attachments`. | → `tickets`, → `ticket_comments`, `author_id` → `profiles` |
| `comment_mentions` | Qui est mentionné dans quelle note interne. | → `ticket_comments`, → `profiles` |
| `timesheet_weeks` | État de la semaine d'une personne (lundi) : soumise, validée, à corriger. Sans ligne = brouillon. | → `profiles` |
| `timesheet_week_events` | Historique des soumissions, validations, renvois et réouvertures. | → `profiles` |
| `time_entries` | Heures saisies : une ligne = une personne, un jour, un projet / ticket / « Hors projet » + libellé. Depuis le lot D : `activity_type` (11 types), `client`, `location` (≤ 80 car.), `billable` (défaut non). Depuis les trois vues : `start_time` (heure de début facultative) et **plusieurs saisies possibles pour la même personne, le même jour et la même ligne** (l'index unique « une saisie par case » est devenu un index ordinaire `time_entries_cell`). | → `profiles`, → `projects`, → `tickets` |
| `notifications` | Cloche : nouveau ticket helpdesk, assignation, mention, pièce jointe, relance et réponse aux feuilles de temps. | → `profiles`, → `tickets` |
| `agent_logs` | Journal de chaque analyse de l'IA : modèle, version du prompt, durée, jetons, coût estimé, erreur. **Aucun contenu de demande.** | → `tickets` |
| `email_logs` | Journal de chaque e-mail envoyé ou en échec (type, destinataire, statut, erreur). | → `tickets` |
| `automation_runs` | Journal des automatisations (relance des feuilles de temps) : date, déclenchement, résultat, nombre d'e-mails. | `started_by` → `profiles` |
| `internal_secrets` | Secret partagé entre la tâche planifiée et l'Edge Function. **Illisible depuis l'application** (RLS sans politique). | — |

## Règles d'accès (RLS), table par table

`super_admin` (SA), `membre` (M), `collaborateur` (C). « Ses projets » = projets où la personne est dans `project_members`.

| Table | Lire | Écrire |
| --- | --- | --- |
| `profiles` | soi-même ; SA : tous ; M : les personnes de ses projets | soi-même (jamais le rôle ni l'e-mail) ; SA : tous (seule à changer un rôle) |
| `projects` | SA : tous ; M : ses projets ; C : aucun (noms via fonctions) | créer / archiver : SA ; M : modifier ses projets |
| `project_members` | soi-même ; SA : tous ; M : membres de ses projets | SA seulement |
| `tickets` | SA : tous ; M : ceux de ses projets ; C : ceux qu'il a demandés (`requester_id`) | SA : tout, dont supprimer ; M : créer / modifier sur ses projets actifs ; C : lecture seule |
| `ticket_comments` | si on peut lire le ticket ; les notes `interne` jamais lues par un C | auteur : créer / modifier / supprimer SES commentaires ; une réponse déjà envoyée par e-mail n'est plus modifiable ; colonnes de trace d'e-mail écrites par le serveur |
| `sprints` | SA ; M : ses projets ; jamais un C | mêmes personnes, projet actif : créer, modifier nom / objectif / dates, supprimer un sprint **planifié** ; statut et rapport par `start_sprint` et `complete_sprint` seulement ; sprint terminé figé |
| `ticket_links` | super admins et équipe, si la personne peut lire les **deux** tickets ; jamais un collaborateur | même règle pour créer et supprimer ; aucune modification |
| `ticket_events` | super admins et membres du projet du ticket ; jamais un collaborateur | personne depuis l'application (écrit par le trigger `log_ticket_events` ; effacé seulement avec le ticket) |
| `time_entries` | ses propres heures ; SA : toutes (lecture seule) | ses propres heures seulement, jamais celles d'un autre (même SA) ; M : sur ses projets, C : sur tout projet actif |
| `notifications` | les siennes | `read_at` des siennes seulement ; création par triggers / serveur |
| `agent_logs`, `email_logs`, `automation_runs` | SA | serveur seulement (clé secrète) |
| `internal_secrets` | personne (hors serveur) | serveur seulement |

Les visiteurs sans compte n'ont **aucun droit** sur les tables : le formulaire public passe par l'Edge Function `submit-helpdesk` et par des
fonctions SQL réservées à `service_role` (`list_helpdesk_projects`, `create_helpdesk_ticket`).

## Vues de la liste des tickets

Les vues prêtes à l'emploi (Tous, Assignés à moi, Non assignés, Urgents ouverts, Bloqués, Demandes helpdesk) sont calculées à l'écran à partir des tickets que la
base autorise la personne à lire (leurs compteurs respectent donc la RLS). Les **vues personnelles** (« Enregistrer cette vue ») sont stockées dans le navigateur
(`localStorage`, une liste par personne) : aucune table, rien à migrer ; elles ne suivent pas la personne d'un appareil à l'autre (limite connue, voir `roadmap-v2.md`).

## Corbeille des tickets

`tickets.deleted_at` / `deleted_by` (colonnes ajoutées, rien d'existant modifié). Un ticket « supprimé » reste en base 30 jours : une politique RLS **restrictive**
(`tickets_hide_deleted`, `for select using (deleted_at is null)`) le rend invisible pour tout le monde (super admins compris), donc aussi pour le tableau de bord
(`get_dashboard` est en `security invoker`), les listes, le Kanban et les compteurs. Les colonnes ne se modifient que par des fonctions `security definer`
(un trigger refuse tout `update` direct) : `trash_ticket`, `restore_ticket` (équipe du projet ou super admin), `purge_ticket` (super admin, seulement depuis la
corbeille), `list_trash()` (corbeille visible selon les droits) et `purge_expired_trash()` (tâche `pg_cron` `purge-corbeille`, 3 h 30 UTC chaque nuit ; écrit une ligne
dans `automation_runs`). Deux contraintes `CHECK` ont dû être **élargies** (pas de donnée touchée) : `automation_runs.task` accepte `purge_corbeille`.

## Fiche ticket (lot C)

Colonnes ajoutées à `tickets` (toutes facultatives) : `ticket_type` (tâche, bug, évolution, support, autre : contrainte `CHECK`, distinct de la catégorie validée après l'IA),
`due_date` et `estimate_minutes` (pas de 15 minutes, 1 000 h maximum). Table `ticket_events` : une ligne par changement, écrite par `log_ticket_events` (après insertion ou modification
d'un ticket) avec le nom de la personne au moment du changement (« Système » quand personne n'est connecté, par exemple l'analyse IA) ; les tickets existants ont reçu leur ligne
« créé », l'historique des changements passés n'existe pas. Fonction `ticket_time_spent(ticket)` : **renvoie seulement le total** des heures du ticket (équipe du projet seulement), pour la barre
« temps passé sur prévu » : les heures de chacun restent privées (règle M5), l'onglet « Temps » ne liste que les heures que la personne a le droit de lire. Limite : les nouvelles colonnes se lisent
avec les mêmes droits que les autres champs d'un ticket (un collaborateur peut donc, par l'API, lire l'estimation de sa demande ; l'écran ne la montre pas).

## Types, sous-tickets et liens (V2, lot 1)

Migration additive `20261228100000_types_sous_tickets_liens.sql`.

- `tickets.issue_type` : `epic`, `story`, `tache` (défaut), `bug`, `sous_tache`. L'ancienne colonne `ticket_type` est conservée mais n'est plus utilisée.
- `tickets.story_points` : 1, 2, 3, 5, 8, 13 ou vide (« ? » à l'écran).
- `tickets.parent_id` : contrôlé par le trigger `tickets_check_hierarchy`. Une sous-tâche a toujours un parent (Story, Tâche ou Bug) ; Story, Tâche et Bug ont une Epic ou rien ; une Epic n'a pas de parent ; parent et enfant sont dans le même projet.
- `ticket_links` : source, cible, type (`bloque`, `doublon`, `lie`, `cause`), auteur. Une seule ligne par lien ; « est bloqué par » ou « est causé par » est calculé à l'affichage. Un lien ne se modifie pas : on le supprime et on le recrée.
- Corbeille : `trash_ticket` emmène les sous-tâches et détache les tickets d'une Epic ; `restore_ticket` ramène les sous-tâches.
- `get_dashboard` ne compte pas les Epics. Les changements de type, de points et de parent sont écrits dans `ticket_events` ; les liens ne le sont pas (le numéro d'un ticket d'un autre projet pourrait être révélé).

## Sprints (V2, lot 2)

Migration additive `20261229100000_sprints.sql`. Aucun ticket existant modifié : ils restent tous dans le backlog.

- Un seul sprint actif par projet (index unique `sprints_one_active`). Sans nom, la base propose « Sprint N + 1 ».
- `tickets_check_sprint` : jamais d'Epic dans un sprint ; une sous-tâche suit toujours son parent ; ticket et sprint dans le même projet ; un sprint terminé ne reçoit plus de ticket, et un ticket fait qui est rouvert ensuite revient au backlog.
- `start_sprint` : fixe nom, objectif et dates, refuse un sprint vide ou un deuxième sprint actif.
- `complete_sprint(sprint, destination)` : enregistre le rapport, puis déplace les tickets non terminés vers le backlog, un sprint planifié ou un nouveau sprint. Les tickets faits restent dans le sprint.
- `sprint_time_spent` : total des heures depuis le début du sprint, jamais les heures de chacun.
- Les changements de sprint sont écrits dans `ticket_events`.

## Mentions et pièces jointes (V2, lot 3)

- `ticket_attachments` : lecture = droit de lire le ticket ; un fichier d'une note interne n'est jamais visible d'un collaborateur. Ajout : équipe du projet (projet actif) ou demandeur sur sa demande. Suppression : l'auteur ou une super admin.
- `comment_mentions` : seulement dans une note interne, seulement des personnes de `mentionable_people(ticket)`.
- Bucket privé, 10 Mo, SVG refusé, URL signées. `orphan_attachment_files` liste les fichiers sans ligne ; `cleanup-attachments` les efface chaque nuit (3 h 45 UTC).

## Validation des feuilles de temps (V2, lot 4)

- `timesheet_weeks` et `timesheet_week_events` : chacun lit les siennes, une super admin lit tout ; **aucune écriture directe**.
- `submit_timesheet_week(lundi, commentaire)` : sa propre semaine, commencée, avec au moins une saisie.
- `review_timesheet_week(personne, lundi, décision, motif)` : super admin ; motif obligatoire pour un renvoi ; jamais sa propre semaine, sauf s'il n'y a qu'une super admin (`self_review`).
- `reopen_timesheet_week(personne, lundi)` : super admin ; la semaine redevient un brouillon.
- `time_entries_a_week_lock` : refuse toute saisie, modification ou suppression dans une semaine soumise ou validée ; laisse passer les cascades (suppression définitive d'un ticket ou d'un compte).
- Chaque décision crée une notification avec `week_start` (la cloche ouvre la bonne semaine).

## Thème (V2, lot 5)

`profiles.theme` : `clair` (défaut), `sombre`, `systeme`. Modifiable par la personne seule (`profiles_a_personal_fields_guard`).

## Fonctions et triggers à connaître

- `handle_new_user` (trigger sur `auth.users`) : crée le profil, **refuse toute adresse hors `@kwark.education`**, rôle par défaut `collaborateur`.
- `protect_profile_fields` : seule une SA change un rôle, l'e-mail est immuable, il reste toujours au moins une SA.
- `time_entries_before_write` : pas de 15 min, 24 h max par personne et par jour (somme de toutes les saisies du jour), pas de saisie sur un projet archivé, ticket du bon projet.
- `time_entries_default_type` : si aucun type n'est fourni, `ticket` (ligne liée à un ticket), `projet` (projet sans ticket) ou `tache` (hors projet). Reprise des lignes existantes (migration `20261221160000`) : ligne avec ticket → `ticket`, avec projet → `projet`, « Hors projet » classé d'après les mots du libellé (réunion, formation, déplacement, absence, salon, avant-vente, veille, administratif) et `tache` à défaut ; le contrôle `time_entries_before_write` a été mis de côté le temps de cette reprise seulement, puis réactivé.
- `notify_new_helpdesk_ticket`, `notify_ticket_assigned` : notifications (jamais pour une auto-assignation).
- `get_dashboard(p_project_id)` : tous les chiffres du tableau de bord, en `security invoker` (la RLS de la personne s'applique).
- `get_ai_suggestion`, `resolve_ai_suggestion` : seul accès à `ai_draft` / `ai_reason` (colonnes non lisibles par SELECT).
- `late_timesheet_people`, `unsubmitted_timesheet_people(lundi)`, `run_timesheet_reminders_cron` : relance des semaines non soumises (serveur seulement).

## Tests

Un fichier par étape dans `supabase/tests/` (`npm run db:test`) : chaque test joue les rôles réels (`set local role authenticated` + identité simulée) et
est annulé à la fin. Voir aussi [`roles.md`](roles.md).

## Fonctions ajoutées par UX-3 (migration `20261222100000_backlog_signaler.sql`)

| Fonction | Rôle | Droits |
| --- | --- | --- |
| `reorder_tickets(project, ids[])` | enregistre l'ordre d'une liste de tickets (`position` = rang × 1000), en une opération | `security invoker` : la RLS décide (équipe du projet, super admin) |
| `project_time_spent(project)` | total des minutes par ticket d'un projet (jamais les heures de chacun) | équipe du projet, refus sinon |
| `report_platform_issue(type, description, page)` | crée un ticket dans le projet interne, au nom de la personne connectée (bug, donnée, fonctionnalité, idée) ; 10 retours par heure | tout compte connecté, jamais un visiteur |

## Audit de sécurité

Les droits d'exécution des fonctions, la purge de la corbeille, `internal_secrets`, les index de clés étrangères et les politiques de `notifications` ont été revus dans l'[audit de sécurité](audit-securite.md) (migration `20261224100000_audit_securite.sql`, test `supabase/tests/m18_audit_securite.sql`).
