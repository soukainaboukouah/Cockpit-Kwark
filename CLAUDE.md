# KBoard — notes pour Claude

> L'application s'appelle **KBoard** (ancien nom : « Cockpit Kwark »). Ne pas renommer l'adresse `cockpit-kwark.vercel.app`, le dépôt GitHub `Cockpit-Kwark` ni le projet Supabase.

Application de helpdesk et de pilotage de projets, réservée aux équipes de Kwark Éducation.
L'utilisatrice ne code pas : expliquer chaque étape en français, simplement.

## Règles non négociables

- **Comptes réservés aux adresses `@kwark.education`.** Vérifié côté client, côté Edge Function
  et dans la base (trigger sur `auth.users`, seul rempart pour l'inscription directe).
- **Création de compte** : soit une `super_admin` invite (écran Administration → Edge Function `invite-user`),
  soit la personne s'inscrit seule sur `/inscription` (adresse `@kwark.education` uniquement, confirmation par
  e-mail obligatoire, rôle `collaborateur` par défaut ; seule une super admin change ensuite le rôle).
- **Aucune clé, aucun mot de passe dans le code ni dans un commit.** Tout passe par des variables
  d'environnement (`.env`, ignoré par git ; modèle dans `.env.example`). La clé secrète
  (service role) n'existe que côté serveur, dans les Edge Functions.
- **Toute modification de base = une migration SQL** dans `supabase/migrations/`
  (`AAAAMMJJHHMMSS_description.sql`), committée dans le repo. Jamais de modification manuelle
  non versionnée. Appliquer avec `npm run db:push`, **après** `npm run db:backup` (sauvegarde dans `backups/`, jamais commitée).
- Toute table a la **RLS activée** avec des politiques explicites.
- **Avant de supprimer quoi que ce soit dans la base, montrer la liste exacte à Soukaina et attendre son accord.**
  Seule exception (accord du 28 déc. 2026) : un test peut effacer seul les données **fictives qu'il vient de créer** : comptes `ux.*`,
  projets « UX … » et leurs tickets, lignes du journal d'e-mails vers les adresses fictives en `@exemple.fr` et `@exemple-long.fr`.
  Pour tout le reste, y compris les traces d'un ancien test : liste d'abord, accord ensuite.

## Rôles (enum `user_role`)

| Rôle | Accès |
| --- | --- |
| `super_admin` | Tout + Administration. Plusieurs possibles. Seules à pouvoir changer un rôle. |
| `membre` | Projets, Tickets, Ma feuille de temps, Tableau de bord. Voit les profils des personnes de ses projets. |
| `collaborateur` | Helpdesk, Mes demandes, Ma feuille de temps. Ne voit que son propre profil. |

## Stack et structure

- React + Vite + TypeScript + Tailwind CSS (v4, plugin `@tailwindcss/vite`), React Router.
- Supabase : client dans `src/lib/supabase.ts` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`).
- `supabase/migrations/` : schéma et RLS. `supabase/functions/` : Edge Functions (Deno).
- `scripts/db-push.mjs` : applique les migrations via l'API de gestion Supabase (HTTPS) et les
  inscrit dans `supabase_migrations.schema_migrations` (compatible `supabase db push`).
  Utile car l'environnement cloud n'autorise que le HTTPS (pas de connexion Postgres directe).
- Edge Functions déployées avec `npm run functions:deploy` (bundling côté serveur, sans Docker).

## Avancement

- **M0** : setup (Vite, Tailwind, Supabase, CLI, docs).
- **M1** : connexion et rôles. Tables `profiles` et `project_members` (FK vers `projects` à ajouter
  quand la table existera), trigger `handle_new_user` (crée le profil, refuse hors domaine),
  trigger `protect_profile_fields` (rôle modifiable seulement par une super admin, e-mail non
  modifiable, au moins une super admin), Edge Function `invite-user`, écrans Connexion,
  Choix du mot de passe, Mot de passe oublié, Administration. Les autres pages affichent
  « Bientôt disponible ». Tests RLS : `supabase/tests/m1_roles_rls.sql` (`npm run db:test`).
- **M1b** : design system Kwark. Tokens (couleurs, rayons, ombres, police) dans le bloc `@theme` de
  `src/index.css` (Tailwind v4, pas de tailwind.config). Composants réutilisables dans
  `src/components/ui/` (Button, Input/Textarea/SelectField, Card, Badge/StatusBadge/PriorityBadge,
  Modal, Sidebar, PageHeader, EmptyState, Loader, Alert, AuthCard) : toujours les utiliser plutôt que
  d'écrire des classes à la main. Icônes : lucide-react. Vitrine : `/design-system` (super admins seulement ; démarche dans `docs/design-system.md`). Composants de base : `Menu`, `Popover`, `Toast` (`useToast`), `Drawer`, `Skeleton`, `ErrorState` ; test : `npm run test:socle`. Jamais de valeur de couleur en dur dans un composant : ajouter un token dans `src/index.css`.
  Aucune logique ni règle d'accès modifiée.
- **M2** : projets et tickets (F2). Tables `projects`, `tickets` (numéro lisible à partir de 1001,
  colonnes `ai_*` vides pour F4), `ticket_comments`, FK `project_members` → `projects`. `resolved_at`
  géré par trigger. RLS : super admin = tout ; membre = projets/tickets de SES projets (jamais de
  suppression de ticket) ; collaborateur = lecture seule de ses demandes (`requester_id`) ; commentaires
  = chacun modifie/supprime les siens. Projets jamais supprimés : archivés par une super admin.
  Écrans : `/projets` (cartes), `/projets/:id` (Backlog + Kanban glisser-déposer `@dnd-kit/core`),
  `/tickets/:n` et `/mes-demandes/:n` (fiche + commentaires), `/mes-demandes`. Tests :
  `supabase/tests/m2_projets_tickets_rls.sql`.
  Toujours lire les tickets avec la liste de colonnes `TICKET_COLUMNS` (jamais `*`) : `ai_draft` et
  `ai_reason` ne sont pas lisibles depuis l'application. La page « Tickets » du menu reste « Bientôt disponible ».
- **M3** : helpdesk et notifications (F3). Page publique `/helpdesk` (menu de l'app si connecté, sans
  menu sinon) et `/mentions-rgpd`. Edge Function **publique** `submit-helpdesk` (`verify_jwt: false` dans
  `supabase/config.jsonc`) : actions `list_projects` (noms des projets actifs) et `submit` (validation,
  champ piège `website`, limite 5 demandes/heure/e-mail, création). Les visiteurs n'ont AUCUN droit sur les
  tables : tout passe par les fonctions SQL `list_helpdesk_projects` et `create_helpdesk_ticket`
  (réservées à `service_role`). `tickets.consent_at` = preuve du consentement RGPD (jamais lisible par
  l'app). Table `notifications` (RLS : chacun voit et modifie seulement `read_at` des siennes), trigger
  `notify_new_helpdesk_ticket` (membres du projet + super admins, jamais les collaborateurs), Realtime
  activé. Cloche dans l'en-tête (`NotificationBell`), page Tickets (`/tickets`, filtres), bouton
  « Répondre par mail » (mailto, vouvoiement) sur les tickets helpdesk (remplacé en M7 par l'envoi depuis KBoard). `vercel.json` : réécriture vers
  `index.html` (main est déployé automatiquement sur Vercel). Tests : `supabase/tests/m3_helpdesk_notifications.sql`.
  Un collaborateur connecté qui utilise `/helpdesk` : nom/e-mail viennent du profil côté serveur et
  `requester_id` est rempli (la demande apparaît dans « Mes demandes »).

- **M4** : tri des tickets par l'IA (F4). Edge Function `triage-ticket` (`verify_jwt: false`, elle vérifie
  elle-même l'appelant : clé serveur depuis `submit-helpdesk`, ou super admin / membre du projet pour
  « Relancer l'analyse »). Modèle `claude-sonnet-5-5`, réponse en JSON strict (schéma `output_config.format`),
  un nouvel essai puis `ai_status = 'echec'`, `prompt_version` dans `agent_logs` (actuellement `triage-v2`).
  Le contenu de la demande est encadré par `<demande>` et traité comme une donnée, jamais comme une
  instruction. La clé Anthropic = secret Supabase `ANTHROPIC_API_KEY` uniquement. `tickets.ai_status`
  (en_attente, propose, valide, ignore, echec) et `tickets.category` (validée par un humain). `ai_draft` et
  `ai_reason` restent illisibles par SELECT : lecture via la fonction SQL `get_ai_suggestion`, validation via
  `resolve_ai_suggestion` (équipe du projet seulement, projet actif). Table `agent_logs` (lecture super admin,
  écriture serveur seulement ; coût = estimation). Realtime activé sur `tickets` (hook `useTicketsRealtime`).
  Écrans : encadré « Suggestion de l'IA » (fiche ticket), badges `AiBadge`, page `/journal-ia`.
  Tests : `supabase/tests/m4_triage_ia.sql`.

- **M5** : feuilles de temps (F5). Table `time_entries` (une ligne = une personne, un jour, un projet / ticket / « Hors
  projet » avec `activity_label`). Contrôles dans le trigger `time_entries_before_write` (messages en français) :
  durée par pas de 15 min, 24 h max par personne et par jour (verrou consultatif), pas de saisie sur un projet
  archivé, ticket du bon projet. RLS : chacun lit, crée, modifie, supprime SEULEMENT ses heures ; super admin = lecture
  de tout, jamais de modification des heures des autres ; membre = saisie sur SES projets, collaborateur = sur tout
  projet actif (il ne lit pas `projects` : noms via la fonction `list_timesheet_projects`). Écrans : `/feuille-de-temps`
  (grille de la semaine, enregistrement automatique par case, `parseDuration` accepte `1,5`, `1h30`, `45 min`) et
  `/feuilles-equipe` (super admins : tableau, filtres, détail, export CSV `;` + BOM + apostrophe devant `= + - @`).
  Fonctions pures dans `src/lib/timesheet.ts` et `src/lib/csv.ts`. Tests : `supabase/tests/m5_feuilles_de_temps.sql`.

- **M6** : tableau de bord et données de démo (F6). Fonction SQL `get_dashboard(p_project_id)` en `security invoker` :
  tous les chiffres sont calculés par la base avec les droits de la personne connectée (RLS de F2/F5 appliquée
  automatiquement : membre = SES projets et SES heures, super admin = tout, collaborateur = refusé). Écran
  `/tableau-de-bord` (membre, super admin) : 5 cartes (la carte « bloqués » est rouge et mène à `/tickets?statut=bloque&projet=…`,
  que `TicketsPage` lit), 3 graphiques dessinés à la main et accessibles (`src/components/charts/` : barres et courbes,
  info-bulle au survol ET au clavier, résumé texte, tableau de données), filtre par projet, temps réel
  (`useRealtimeRefresh` sur `tickets` et `time_entries`). Explications de chaque indicateur : `docs/dashboard.md`.
  Données de démo : `npm run seed:demo` / `npm run seed:reset` (`scripts/seed-demo.mjs`) ; comptes `demo.karim|lea|hugo@kwark.education`
  créés directement en base (aucun e-mail), mot de passe généré dans `demo-identifiants.local` (ignoré par Git) ;
  les projets de démo sont ceux créés par un compte de démo ; ne touche jamais aux vrais comptes. Tests :
  `supabase/tests/m6_tableau_de_bord.sql` et `UX_ONLY=tableau-de-bord npm run test:ux` (test ciblé ; le test complet est relancé en fin de projet).

- **M7** : e-mails (Resend), petit à petit vers la V2 (`docs/roadmap-v2.md`). Edge Function `send-email` (`verify_jwt: false`,
  elle vérifie elle-même l'appelant ; le destinataire n'est JAMAIS lu dans la requête mais relu en base) avec l'**adaptateur**
  `supabase/functions/_shared/email.ts` (interface `EmailProvider`, aujourd'hui Resend ; changer de service = ajouter une classe,
  secret `EMAIL_PROVIDER`). Secrets Supabase : `RESEND_API_KEY`, `EMAIL_FROM` (expéditeur), `APP_URL` (facultatif). Trois e-mails :
  accusé de réception (appelé par `submit-helpdesk`, en arrière-plan), réponse au demandeur, assignation. Un envoi qui échoue ne
  bloque rien : il est écrit dans `email_logs` (lecture super admin). Fiche ticket : sélecteur « Note interne / Réponse au demandeur
  (e-mail) » ; `ticket_comments.visibility` (`interne` jamais lu par un collaborateur), `email_status`/`emailed_to` écrits par le serveur
  seulement ; une réponse déjà envoyée n'est plus modifiable. Valider une suggestion IA n'envoie jamais d'e-mail (le brouillon pré-remplit
  seulement le champ). Notification `assignation` créée par trigger (jamais pour une auto-assignation ni pour une écriture sans personne
  connectée). **Avant toute migration : `npm run db:backup`.** Tests : `supabase/tests/m7_emails_notes_internes.sql`.

- **M8** : « Mon travail » (`/mon-travail`, version simplifiée du lot 4 de la V2), page d'arrivée des membres et super admins (le
  collaborateur arrive toujours sur Helpdesk ; `homePathFor` dans `src/lib/roles.ts`). Aucune migration : tout est lu avec les droits de la
  personne (RLS). En-tête (date, « Bonjour {prénom} », phrase d'aide), 4 cartes cliquables (`StatCard`, composant partagé avec le tableau de
  bord), mini-Kanban de MES tickets (`KanbanBoard` avec options `action` / `projectName` / `showAssignee`, glisser-déposer souris et clavier,
  actions Démarrer / Saisir mes heures / Ouvrir / Rouvrir, fait = 14 derniers jours), colonne « À traiter » (demandes helpdesk non assignées
  de mes projets, bouton « M'assigner ») et histogramme des heures lun–ven (objectif 35 h). Actions optimistes avec toast « Annuler »,
  temps réel (`useRealtimeRefresh`). Menu : Mon travail, Tickets, Projets, Ma feuille de temps, Feuilles de l'équipe, Helpdesk, Mes demandes,
  Tableau de bord, Administration ; **Journal de l'IA = onglet de l'Administration** (`/administration/journal-ia`, `AdminShell`).
  Liens : `/tickets?assigne=moi&statut=…&priorite=…`, `/projets/:id?nouveau=1` (ouvre le formulaire de ticket).
  Pas de statut « En attente », pas d'échéance, pas de Ctrl K (V2).

- **M9** : corrections du tableau de bord. Barres pleine largeur (libellé / barre / valeur, sans axe gradué ; la plus longue = 100 %), 5 cartes cliquables vers la liste filtrée (`/tickets?statut=ouverts|bloque`, `priorite=urgente`, `origine=helpdesk&depuis=AAAA-MM-JJ`), accords singulier/pluriel. `TicketsPage` lit aussi `statut=ouverts`, `origine` et `depuis`.

- **M10** : inscription en libre-service (`/inscription`, `SignupPage`) : nom, e-mail `@kwark.education`, mot de passe (8 caractères mini) ;
  `supabase.auth.signUp` → e-mail de confirmation (modèle en français) → compte `collaborateur`. Aucune migration : le trigger
  `handle_new_user` refusait déjà tout autre domaine et ignore le rôle passé dans les métadonnées. Réglages Auth (hors dépôt, à faire dans le
  tableau de bord Supabase) : « Allow new users to sign up » activé, confirmation d'e-mail obligatoire, longueur mini 8. Tests :
  `supabase/tests/m10_inscription.sql`.

- **M11** : relance des feuilles de temps + journal des automatisations (Administration → onglet **Automatisations**, `/administration/automatisations`).
  Tâche `pg_cron` « relance-feuilles-de-temps » (`0 14,15 * * 5` UTC ; la fonction `run_timesheet_reminders_cron` ne continue que s'il est 16 h à Paris) →
  `pg_net` → Edge Function **`timesheet-reminders`** (`verify_jwt: false`, vérifie l'appelant : en-tête `x-cron-secret` = secret généré en base dans
  `internal_secrets` (RLS sans politique, illisible par l'application), ou super admin connectée = bouton « Lancer maintenant »). Personnes relancées :
  moins de 35 h dans la semaine en cours (fonction `late_timesheet_people`, réservée à `service_role`, comptes `demo.*` ignorés) → notification
  `relance_feuille_de_temps` + e-mail (journal `email_logs`) + une ligne dans `automation_runs` (lecture super admin, écriture serveur). Paramètre
  facultatif `only_email` (essais) : ne peut que réduire la liste. Tests : `supabase/tests/m11_relance_feuilles.sql`.

- **M12** : liste des tickets (`/tickets`, lot A de la V2). Logique pure dans `src/lib/ticketList.ts` (filtres, tri, page ⇄ adresse : `statut`, `priorite`, `projet`, `assigne=moi|aucun`, `origine`, `depuis`, `q`, `tri=cle:asc|desc`, `page`). Vues prêtes à l'emploi avec compteurs + vues personnelles
  (navigateur : `localStorage`, aucune table). Vrai tableau : tri par colonne (`aria-sort`), statut et assigné modifiables sur place (composant `Menu`), « + M'assigner », titre jamais tronqué,
  menu « ⋯ » (action dangereuse « Supprimer… » en dernier), barre d'actions groupées (statut, priorité, assignation), pagination de 25. Toute modification est optimiste
  avec toast « Annuler » (`applyPatch` / `undo`). Aucune migration. Tests ciblés par lot : `npm run test:ux:lots` (`scripts/ux-lots/`, comptes de démonstration).

- **M13** : corbeille des tickets (lot B de la V2). Migration additive `20261221120000_corbeille_tickets.sql` : `tickets.deleted_at` / `deleted_by`, politique RLS **restrictive**
  `tickets_hide_deleted` (un ticket en corbeille est invisible partout, tableau de bord compris), fonctions `trash_ticket`, `restore_ticket` (équipe du projet ou super admin),
  `purge_ticket` (super admin, depuis la corbeille seulement), `list_trash()`, `purge_expired_trash()` ; tâche `pg_cron` `purge-corbeille` (30 jours, journal `automation_runs`).
  **Un membre peut maintenant supprimer (= mettre en corbeille) un ticket de SES projets** (c'était interdit en M2) ; la suppression définitive reste aux super admins.
  Écrans : menu « ⋯ » de `/tickets` et fiche ticket (`ConfirmByNumberModal` : taper le numéro, toast « Annuler »), page `/tickets/corbeille` (`TrashPage`), carte « Purge de la
  corbeille » dans Administration → Automatisations. Limite : Realtime ne diffuse pas une ligne qui devient invisible (une autre fenêtre ouverte l'enlève au rechargement).
  Tests : `supabase/tests/m12_corbeille.sql`, `npm run test:ux:lots -- lotB`.

- **M14** : fiche ticket (lot C de la V2). Migration additive `20261221140000_fiche_ticket.sql` : `tickets.ticket_type` (tâche, bug, évolution, support, autre), `due_date`, `estimate_minutes`
  (pas de 15 min), table `ticket_events` (historique écrit par le trigger `log_ticket_events`, lisible par l'équipe du projet, jamais par un collaborateur), fonction `ticket_time_spent`
  (total seulement : les heures de chacun restent privées). Fiche (`TicketPage`) : barre d'actions (M'assigner, Répondre au demandeur, `LogTimePopover` « Saisir du temps », Modifier, menu « ⋯ » :
  Copier le lien puis Supprimer… en dernier), onglets Tout / Commentaires / Historique / Temps (`CommentThread` a les props `view`, `extra`, `replyRequest`), type / échéance / temps prévu modifiables sur place,
  `TimeProgress` (barre « temps passé sur prévu », le dépassement est écrit en toutes lettres). Les heures saisies depuis la fiche s'ajoutent à la ligne du jour (une seule ligne par personne, jour et ticket).
  Pas de statut « En attente », pas de pièces jointes, ni sprint ni étiquettes. Tests : `supabase/tests/m13_fiche_ticket.sql`, `npm run test:ux:lots -- lotC`.

- **M15** : feuille de temps (lot D de la V2, simplifié). Migration additive `20261221160000_types_activite_heures.sql` : `time_entries.activity_type` (11 types : ticket, projet, reunion, tache, salon, avant_vente, formation, deplacement, admin, absence, veille ; contrôle CHECK), `client`, `location`, `billable` ; trigger `time_entries_default_type` ; reprise des lignes existantes. Aucune nouvelle table, aucune règle d'accès modifiée. Couleurs des types = tokens `--color-act-*` (`src/index.css`), configuration dans `src/lib/activityTypes.ts`. Écran : panneau latéral `AddLineDrawer` (remplace l'ancienne fenêtre), `ActivityBadge`, `WeekSummary` (3 cartes : total sur 35 h, répartition qui filtre la grille, facturable). Le libellé n'est demandé que hors projet (la base l'efface quand un projet est choisi). Pas de soumission ni de validation des semaines, pas de verrou, pas de favoris. Tests : `supabase/tests/m14_types_activite.sql`, `npm run test:ux:lots -- lotD`.

- **M16** : moins de clics (UX-1, aucune migration). `AssigneeControl` (`src/components/tickets/`) = seule commande d'assignation (M'assigner / Me retirer au survol / flèche pour un autre) dans la liste, le backlog, le Kanban, Mon travail ; `assignTicket` (`src/lib/assign.ts`) enregistre et prévient la personne assignée. Cartes et lignes entièrement cliquables via `rowLinkProps` (`src/lib/ticketContext.ts` : clic, Ctrl/Cmd, molette). Projet : Kanban par défaut, vue mémorisée par personne (`localStorage` `cockpit:vue-projet:{id}`), filtres dans l'adresse (`assigne`, `priorite`, `q`, `vue`). Fiche ticket : `/projets/:projectId/tickets/:n` (même composant que `/tickets/:n`), état de navigation `TicketNavState` (retour à la vue, précédent / suivant, entrée de menu à surligner), fil d'Ariane ; `Sidebar` accepte `active` imposé avec `aria-current` cohérent. Cartes projet : menu « ⋯ » (Modifier, Archiver en dernier). Tests : `npm run test:ux:lots -- lotE`.

- **M17** : « Mon profil » (`/mon-profil`, `ProfilePage`, tous les rôles), ouvert depuis la carte utilisateur du menu. Migrations additives `20261221180000_mon_profil.sql` et `20261221190000_profil_noms_partiels.sql` : `profiles.first_name`, `last_name`, `job_title`, `weekly_target_minutes` (35 h par défaut, pas de 15 min, 1 à 60 h), `notify_assignment_email`, `notify_reminder_email`, `landing_page` (auto, tickets, projets, feuille_de_temps, tableau_de_bord, mes_demandes). Trigger `profiles_a_personal_fields_guard` : SEULE la personne elle-même modifie ces champs (même une super admin non) ; `profiles_b_names_sync` garde `full_name` = prénom + nom. L'objectif personnel sert à `WeekSummary`, « Mon travail » et `late_timesheet_people` (relance du vendredi) ; les Edge Functions `send-email` (assignation) et `timesheet-reminders` respectent les préférences d'e-mail (la notification de la cloche reste). `homePathFor(role, landing)` (`src/lib/roles.ts`) valide la page d'arrivée selon le rôle. `AuthProvider.refreshProfile(true)` relit le profil sans écran de chargement. Avatar coloré stable (`avatarTone`, 7 teintes en tokens). Changement de mot de passe : l'ancien est vérifié par `signInWithPassword`. Administration : sans nom = début de l'e-mail + badge « Profil incomplet ». Tests : `supabase/tests/m15_mon_profil.sql`, `npm run test:ux:lots -- lotF`. Pas de photo (V2).

- **M18** : charte UX-2 (aucune migration). `Select` (liste de choix à pastilles de couleur, remplace tout `<select>` natif ; `SelectField` n'existe plus), `DatePicker` (calendrier, remplace le champ date natif), `DateText` ; dates toujours via `formatDay` / `formatDayTime` / `formatFull` (`src/lib/format.ts`, « 16 déc. »). Trois hauteurs de bouton seulement (`ButtonSize` : lg 44 px, md 36 px, sm 32 px), rayon des boutons 10 px. Largeur de contenu unique `max-w-page` (token `--container-page`, 1 280 px, centrée) posée dans `AppLayout` : ne pas remettre de `max-w-*` sur les pages. La suggestion de l'IA se replie en une ligne une fois validée ou ignorée. Tests : `npm run test:ux:lots -- lotG` (`pickOption`, `pickDate` dans `scripts/ux-lots/lib.mjs`).

- **M19** : backlog façon Jira et « Signaler » (UX-3). Migration additive `20261222100000_backlog_signaler.sql` : `tickets.position` + fonction `reorder_tickets` (security invoker), `project_time_spent` (totaux par ticket, jamais les heures de chacun), `projects.is_system` + projet interne « KBoard · Retours plateforme » (exclu de `list_helpdesk_projects` et `list_timesheet_projects`), `report_platform_issue` (tous les comptes connectés, 10 par heure, ticket au nom de la personne). Écrans : `BacklogTable` (groupes En cours / À faire / Bloqué / Fait replié, colonnes, modification sur place avec `applyPatch` / « Annuler », ordre de « À faire » seulement sans filtre actif, `CreateRow`, actions groupées), `ProjectToolbar` (recherche + `FilterPill` + avatars, filtres dans l'adresse : `assigne`, `priorite`, `type`, `origine`, `q`) commune au Kanban et au backlog, `ReportButton` dans `AppLayout`. Logique pure : `src/lib/projectView.ts`. « Helpdesk » n'est plus dans le menu des membres ni des super admins. Tests : `supabase/tests/m16_backlog_signaler.sql`, `npm run test:ux:lots -- lotH`.

- **M20** : « Ma feuille de temps » en trois vues (Jour / Semaine / Mois). Migration additive `20261223100000_feuille_temps_vues.sql` : `time_entries.start_time` (heure de début facultative) et **plusieurs saisies par case** (l'index unique `time_entries_one_per_cell` est remplacé par l'index ordinaire `time_entries_cell`; la limite de 24 h additionne toutes les saisies du jour). `TimesheetPage` = coque (barre `TimesheetBar`, vue + date dans l'adresse `?vue=&date=` via `useTimesheetPeriod`, vue mémorisée par personne dans `localStorage` `kboard:vue-temps:{id}`, données `useTimesheetData`) ; vues `DayView`, `WeekView` (grille, colonnes collées, `CellDetail` pour une case à plusieurs saisies), `MonthView` (jours Complet / Partiel / Vide écrits). `EntryDrawer` = panneau « Ajouter une activité / Modifier la saisie » ; champs partagés avec « Ajouter une ligne » dans `EntryFields`. Objectif du jour = objectif hebdomadaire ÷ 5. Export CSV de la période affichée (`timesheetCsv.ts`). Fonctions pures dans `src/lib/timesheet.ts` (`periodRange`, `monthWeeks`, `dayStatus`, `parseTimeOfDay`…). Tests : `supabase/tests/m17_feuille_temps_vues.sql`, `npm run test:ux:lots -- lotI`.

- **M21** : gros volumes (aucune migration). « Mon travail » : cartes compactes (`compact` dans `CardOptions` de `KanbanBoard` : numéro, titre sur 2 lignes, point de priorité, projet ; temps passé et action révélés au survol et au focus clavier, toujours visibles sur écran tactile), tri `compareWork` (`src/lib/tickets.ts` : urgente, échéance, création), 5 cartes par colonne puis « + N autres » vers `/tickets?assigne=moi&statut=…` (`COLUMN_LIMIT`), colonne « Fait » repliée (`doneFold`, compteur « N faits ces 14 derniers jours »), bascule Kanban / Liste (`MyWorkList`) ; choix mémorisés par personne avec `usePersisted` (`kboard:vue-travail:{id}`, `kboard:travail-fait:{id}`). Temps passé lu avec `project_time_spent` (total du ticket, jamais les heures de chacun). Kanban de projet : option `fixedHeight` (colonnes à la hauteur de la fenêtre via `--col-h`, défilement interne, en-tête collé avec son compteur ; sur tablette les 4 colonnes restent sur une ligne avec défilement horizontal du tableau). Tests : `npm run test:ux:lots -- lotJ`.

- **M22** : audit de sécurité et documentation (migrations `20261224100000_audit_securite.sql` et `20261224100100_message_refus_kboard.sql`, droits resserrés, index et politiques seulement). `EXECUTE` retiré à `public`, `anon` et `authenticated` sur toutes les fonctions de déclenchement ; `purge_expired_trash` n'accepte que la tâche planifiée, le serveur ou une super admin « à la main » ; `internal_secrets` : refus explicite ; 7 index sur clés étrangères ; politiques `notifications` en `(select auth.uid())`. **Toute nouvelle fonction SQL doit retirer le droit d'exécution à `anon` (et à `authenticated` si elle n'est pas appelée par l'application) ou contrôler l'appelant.** `vercel.json` pose les en-têtes HTTP (HSTS, CSP, anti-cadre, `nosniff`, Referrer-Policy, Permissions-Policy) : en cas de nouvel hôte externe, l'ajouter à la CSP. Rapport : `docs/audit-securite.md` (relance : `npm run audit:securite`, `npm run db:test`, gitleaks, npm audit) ; secrets : `docs/securite-secrets.md` ; passation : `docs/DOCS.md` (le `README` suit le modèle LION). Tests : `supabase/tests/m18_audit_securite.sql`.

- **M23** : V2 lot 1 (`docs/plan-v2.md`), types, story points, sous-tickets, liens. Migration additive `20261228100000_types_sous_tickets_liens.sql` : `tickets.issue_type` (`epic`, `story`, `tache`, `bug`, `sous_tache` ; `ticket_type` n'est plus écrit, gardé pour l'historique), `parent_id`, `story_points` (1, 2, 3, 5, 8, 13 ou vide = « ? »), trigger `tickets_check_hierarchy` (seul garant de la hiérarchie : ses messages français s'affichent tels quels), table `ticket_links` (une ligne par lien, inverse calculé dans `src/lib/ticketLinks.ts` ; il faut pouvoir lire les DEUX tickets ; rien pour un collaborateur). Corbeille : un parent emmène ses sous-tâches et les ramène, les tickets d'une Epic sont détachés. Les Epics sont exclues des cartes Kanban et des compteurs (liens du tableau de bord et de « Mon travail » : `type=hors_epic`) ; les sous-tâches n'apparaissent dans un projet que par la recherche ou le filtre Type (sinon « 2/3 » sur le parent), avec un vrai numéro de ticket. Écrans : fiche (`ChildTickets`, `LinkedTickets`, `TicketPickerModal`, `useTicketRelations`), `EpicsPanel` au-dessus du backlog, colonne Points, `InlineCreate`, `ChipGroup`. Un texte `sr-only` dans une colonne défilante doit avoir un parent `relative` (sinon la page s'allonge). Tests : `supabase/tests/m19_types_sous_tickets_liens.sql`, `npm run test:ux:lots -- lotK`.

- **M24** : V2 lot 2, sprints. Migration additive `20261229100000_sprints.sql` : table `sprints` (`planifie` → `actif` → `termine`, un seul actif par projet garanti par un index unique, `report` = photo à la clôture), `tickets.sprint_id` (vide = backlog), trigger `tickets_check_sprint` (jamais d'Epic ; une sous-tâche suit toujours son parent ; un sprint terminé ne reçoit plus rien ; un ticket fait rouvert après la clôture revient au backlog). Statut et rapport ne changent que par `start_sprint` et `complete_sprint` ; `sprint_time_spent` = total seulement. Rien pour un collaborateur. Projet : onglets **Backlog / Sprint actif** (le Kanban de tout le projet n'existe plus ; `vue=kanban` ouvre le sprint) ; `BacklogTable` = un bloc par sprint ouvert, Backlog, Terminés (replié), glisser d'un bloc à l'autre et ordre dans chaque bloc (sans filtre) ; tableau du sprint = `SprintSummary` (chiffres jamais filtrés) + `KanbanBoard` `fixedHeight` ; les sous-tâches se déplient DANS la carte du parent (`CardOptions.subtasks`), jamais en cartes. Fenêtres `SprintModals`, rapport `/projets/:id/sprints/:sprintId` (`SprintReportPage`). Logique pure et appels : `src/lib/sprints.ts`. Tests : `supabase/tests/m20_sprints.sql`, `npm run test:ux:lots -- lotL` ; `openSprint` / `closeSprint` dans `lib.mjs`.

- **M25** : V2 lot 3, mentions, pièces jointes, notifications. Migrations `20261230100000_mentions_pieces_jointes.sql` et `20261230110000_personnes_mentionnables.sql` : tables `comment_mentions` et `ticket_attachments`, bucket privé `ticket-attachments` (10 Mo, PDF, images, Word, Excel ; **SVG refusé** ; URL signées), `mentionable_people(ticket)`, notifications `mention` / `piece_jointe`, préférence `notify_mention_email`. On ne mentionne que des personnes qui lisent le ticket, dans une **note interne** (donc jamais un collaborateur) ; l'e-mail de mention ne contient jamais le texte de la note. Un collaborateur ajoute des fichiers à SES demandes et ne voit pas ceux des notes internes. Fichiers orphelins effacés chaque nuit par l'Edge Function `cleanup-attachments` (journal `automation_runs`). Écrans : `AttachmentsSection`, `MentionTextarea`, `CommentThread`. `db:backup` ne sauvegarde pas les fichiers. Tests : `supabase/tests/m21_mentions_pieces_jointes.sql`, `npm run test:ux:lots -- lotM`.

- **M26** : V2 lot 4, validation des feuilles de temps. Migration `20261230200000_validation_feuilles.sql` : `timesheet_weeks` (personne + lundi ; **pas de ligne = brouillon** ; `soumise`, `validee`, `a_corriger`), `timesheet_week_events` (historique). L'état ne change que par `submit_timesheet_week`, `review_timesheet_week`, `reopen_timesheet_week`. Trigger `time_entries_a_week_lock` : rien ne bouge dans une semaine soumise ou validée, sauf les cascades (`pg_trigger_depth() > 1` : ticket ou compte supprimé définitivement). Personne ne valide sa propre semaine, sauf s'il n'y a qu'une super admin (`self_review` tracé). La relance du vendredi vise les semaines **non soumises**, même à 35 h (`unsubmitted_timesheet_people`). Écrans : `WeekStatusBar` / `WeekNotes`, colonne « Sam · Dim » dépliable, menu replié sur `/feuille-de-temps` (`Sidebar compact`), `/feuilles-equipe` = « Validation des feuilles » (`TeamValidation`, onglet « Heures par jour » = ancien tableau, `?semaine=&vue=heures`), `PendingWeeksBadge`, cloche pour tous les rôles. Tests : `supabase/tests/m22_validation_feuilles.sql`, `npm run test:ux:lots -- lotN`.

- **M27** : V2 lot 5, thème sombre. Migration `20261230220000_theme.sql` : `profiles.theme` (`clair` par défaut, `sombre`, `systeme`, modifiable par la personne seule). Valeurs sombres des tokens dans `:root[data-theme='sombre']` (`src/index.css`) ; `public/theme.js` pose le thème avant l'affichage (la CSP interdit les scripts en ligne), puis `src/lib/theme.ts`. Menu du compte en haut à droite (`UserMenu`). **Jamais `bg-white` ni `text-navy` : utiliser `bg-surface`, `text-heading`, `bg-floating` (élément sombre flottant), `bg-danger-fill` (rouge plein sous texte blanc).** Tout nouveau token de couleur a sa valeur sombre et passe `npm run test:contrastes`. Tests : `supabase/tests/m23_theme.sql`, `npm run test:ux:lots -- lotO`.

## Conventions

- Contraste WCAG AA (détails et ratios : `docs/accessibilite.md`) : boutons principaux en `bg-action`
  (#3D57D9) + texte blanc ; le periwinkle #6580F7 reste décoratif (jamais fond d'un texte blanc) ;
  contour des champs = token `field` (#8794AE), séparateurs et bordures de cartes = `divider`/`line` ;
  liens en `periwinkle-pressed` ; pour du texte coloré sur fond clair, utiliser les tokens `*-ink`
  (succès, alerte, erreur), pas les couleurs vives.

- Interface et messages en français, clairs ; états de chargement et d'erreur partout.
- TypeScript strict, pas d'`enum` TS (option `erasableSyntaxOnly`) : utiliser des unions de chaînes.
- Ne construire que ce qui est demandé pour l'étape en cours.
- **Comptes de test** : toujours supprimer les comptes et données de test à la fin de chaque étape (la base ne
  garde que les vrais comptes). `npm run test:ux` le fait seul et le vérifie.
- **Fenêtres** : toujours utiliser `Modal` (`src/components/ui/Modal.tsx`). Son effet de focus ne dépend que de
  `open` ; ne jamais y remettre `onClose` dans les dépendances (cause du bug « le champ perd le focus à chaque
  caractère »). Dans une fenêtre ou une carte, un `<fieldset>` doit avoir `min-w-0` et les textes longs
  (titres, e-mails) `overflow-wrap:anywhere` ou `truncate`.
- **Test UX/UI** : `npm run test:ux` (rapport `docs/tests-ux.md`). À relancer et à étendre à chaque nouvel écran.
