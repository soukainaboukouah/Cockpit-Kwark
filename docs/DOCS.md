# KBoard : documentation technique de passation

Document pour la personne ou l'équipe qui reprend KBoard (service informatique de Kwark Éducation). Il rassemble le détail technique ; le [`README`](../README.md) donne la vue d'ensemble.
Règles du projet et historique étape par étape : [`CLAUDE.md`](../CLAUDE.md).

## 1. Vue d'ensemble

KBoard réunit le ticketing, le support et les feuilles de temps du pôle IT de Kwark. Trois rôles (`super_admin`, `membre`, `collaborateur`), des comptes réservés aux adresses `@kwark.education`
(invitation par une super admin, ou inscription libre sur `/inscription` avec confirmation par e-mail : rôle `collaborateur`, seule une super admin le change). Un helpdesk public (`/helpdesk`, sans compte) pour les formateurs et étudiants de GoodGrades et MetaKwark.

```
Navigateur (React) ──► Supabase : Auth · API REST (RLS) · Realtime ──► Postgres
        │                                  ▲
        └──► Edge Functions (Deno) ────────┤──► API Claude (tri des demandes)
              submit-helpdesk · triage-ticket · send-email ──► Resend (e-mails)
              invite-user · timesheet-reminders · cleanup-attachments ◄── pg_cron + pg_net (relance du vendredi, purge de la corbeille)
```

Principe de base : **les règles d'accès sont dans la base (RLS), pas dans l'interface**. L'interface masque, la base refuse. Un visiteur n'a aucun droit sur les tables ; le formulaire public passe par une Edge Function.

## 2. Stack et versions

| Rôle | Technologie | Version |
| --- | --- | --- |
| Interface | React, Vite, TypeScript (strict), Tailwind CSS (plugin `@tailwindcss/vite`, pas de `tailwind.config`), React Router, `@dnd-kit/core` (glisser-déposer), lucide-react (icônes) | React 19.3, Vite 8.4, TypeScript 7.0, Tailwind 4.3, React Router 7.18 |
| Base et authentification | Supabase : PostgreSQL avec RLS, Auth, Realtime, client `@supabase/supabase-js` | supabase-js 2.120 |
| Logique serveur | Supabase Edge Functions (Deno) + fonctions SQL (`security definer` / `invoker`) | — |
| IA | API Claude, modèle `claude-sonnet-5-5`, sortie en JSON strict | SDK `@anthropic-ai/sdk` dans la fonction |
| E-mails | Resend, derrière un adaptateur (`supabase/functions/_shared/email.ts`) | — |
| Tâches planifiées | `pg_cron` + `pg_net` (relance du vendredi 16 h Paris, purge nocturne de la corbeille) | — |
| Hébergement | Vercel (site, déployé depuis `main`) ; Supabase (région UE, Paris) | — |
| Tests | Playwright + axe-core (tests UX/UI, accessibilité), tests SQL des règles d'accès, gitleaks, npm audit | Node.js 20 ou plus |

## 3. Modèle de données

18 tables, **RLS activée sur toutes**. Schéma complet : [`schema.dbml`](schema.dbml) (importable dans dbdiagram.io). Règles d'accès table par table et fonctions : [`data-model.md`](data-model.md), rôles : [`roles.md`](roles.md).

| Table | Rôle | Relations | RLS (résumé) |
| --- | --- | --- | --- |
| `profiles` | Un compte : nom, e-mail, rôle, préférences (« Mon profil ») | `id` → `auth.users` | soi-même ; SA : tous ; membre : personnes de ses projets |
| `projects` | Projets (actif / archivé, jamais supprimés) ; projet système « KBoard · Retours plateforme » | `created_by` → `profiles` | SA : tous ; membre : ses projets ; collaborateur : aucun |
| `project_members` | Qui travaille sur quel projet | → `projects`, → `profiles` | écriture : SA seulement |
| `tickets` | Demandes et tâches (numéro lisible dès 1001, statut, priorité, type, échéance, estimation, suggestion IA, corbeille) | → `projects`, assigné et demandeur → `profiles` | SA : tous ; membre : ses projets ; collaborateur : ses demandes en lecture ; politique restrictive : corbeille invisible |
| `ticket_comments` | Fil de discussion, notes internes ou réponses par e-mail | → `tickets`, `author_id` → `profiles` | on lit si on lit le ticket ; notes internes jamais lues par un collaborateur ; chacun modifie les siens |
| `sprints` | Sprints d'un projet (planifié, actif, terminé) et rapport de clôture | → `projects` ; `tickets.sprint_id` → `sprints` | équipe du projet ; jamais un collaborateur |
| `ticket_links` | Liens entre tickets (bloque, doublon, lié, cause) | → `tickets` (deux fois) | équipe pouvant lire les deux tickets |
| `ticket_events` | Historique des changements d'un ticket | → `tickets`, `actor_id` → `profiles` | équipe du projet ; écrit par trigger |
| `ticket_attachments` | Fichiers (bucket privé) et liens d'un ticket ou d'un commentaire | → `tickets`, `ticket_comments` | on lit si on lit le ticket ; ceux des notes internes jamais pour un collaborateur |
| `comment_mentions` | Personnes mentionnées dans une note interne | → `ticket_comments`, `profiles` | équipe du projet |
| `timesheet_weeks`, `timesheet_week_events` | État de chaque semaine et historique | → `profiles` | les siennes ; SA : toutes ; écriture par fonctions |
| `time_entries` | Heures saisies (jour, durée par pas de 15 min, projet / ticket / hors projet, type d'activité, heure de début) | → `profiles`, `projects`, `tickets` | chacun ses heures ; SA lit tout, ne modifie rien |
| `notifications` | Cloche : nouveau ticket, assignation, relance | → `profiles`, `tickets` | les siennes seulement |
| `agent_logs` | Journal de l'IA (modèle, durée, jetons, coût), sans contenu de demande | → `tickets` | SA ; écriture serveur |
| `email_logs` | Journal des e-mails (envoyé / échec) | → `tickets` | SA ; écriture serveur |
| `automation_runs` | Journal des automatisations (relance, purge) | `started_by` → `profiles` | SA ; écriture serveur |
| `internal_secrets` | Secret de la tâche planifiée | — | personne depuis l'API (refus explicite) |

Toute modification de base = **une migration SQL** dans `supabase/migrations/` (`AAAAMMJJHHMMSS_description.sql`), jamais de changement manuel. 35 migrations à ce jour.

## 4. Variables d'environnement et secrets

Modèle : [`.env.example`](../.env.example). `.env` est ignoré par Git. `npm run setup` le crée en posant deux questions.

| Variable | Rôle | Où la configurer |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Adresse du projet Supabase (publique) | `.env` en local ; Vercel → Settings → Environment Variables |
| `VITE_SUPABASE_ANON_KEY` | Clé **publishable** (publique, bornée par la RLS) | `.env` ; Vercel |
| `SUPABASE_PROJECT_REF` | Identifiant du projet, pour la CLI et les scripts | `.env` (poste de la personne qui administre) |
| `SUPABASE_ACCESS_TOKEN` | Jeton d'accès Supabase (migrations, déploiement des fonctions) | `.env` ; **jamais dans le dépôt** |
| `SUPABASE_DB_PASSWORD` | Mot de passe de la base (CLI) | `.env` ; jamais dans le dépôt |
| `ANTHROPIC_API_KEY` | Clé de l'API Claude (tri des demandes) | **Secret Supabase** uniquement (Edge Functions → Secrets) |
| `RESEND_API_KEY` | Clé Resend (e-mails) | **Secret Supabase** uniquement |
| `EMAIL_FROM` | Expéditeur des e-mails, ex. « KBoard <support@votre-domaine> » | Secret Supabase |
| `EMAIL_PROVIDER` | Service d'envoi (`resend` par défaut) | Secret Supabase |
| `APP_URL` | Adresse du site dans les e-mails (facultatif) | Secret Supabase |

Le secret de la tâche planifiée est généré en base par la migration : rien à renseigner. La clé « service role » n'est jamais copiée : les Edge Functions la reçoivent de Supabase.

## 5. Intégrations externes

- **API Claude (Anthropic)** : l'Edge Function `triage-ticket` propose catégorie, priorité, justification et brouillon de réponse pour chaque demande du helpdesk. Une personne de l'équipe valide : l'IA ne modifie jamais un ticket seule. Données envoyées : projet, nom du demandeur, titre, description (jamais l'e-mail) ; la demande est encadrée par `<demande>` et traitée comme une donnée. Chaque analyse est journalisée dans `agent_logs` (page « Journal de l'IA », total du mois ; coût estimé à 2 $ / million de jetons en entrée et 10 $ / million en sortie : la facture d'Anthropic fait foi). Version du prompt : `triage-v2`.
- **Resend (e-mails)** : accusé de réception, réponse au demandeur, assignation, relance du vendredi. Un envoi qui échoue ne bloque rien (journal `email_logs`). Limite : sans domaine d'envoi vérifié chez Resend, seuls les e-mails destinés au propriétaire du compte partent. Changer de service = ajouter une classe dans `_shared/email.ts`.
- **`pg_cron` + `pg_net`** : tâche `relance-feuilles-de-temps` (vendredi 16 h Paris, personnes qui n'ont pas soumis leur semaine), `nettoyage-pieces-jointes` (3 h 45 UTC, fichiers orphelins) et `purge-corbeille` (3 h 30 UTC, tickets en corbeille depuis plus de 30 jours). Journal : Administration → Automatisations. Schémas : [`automatisations.md`](automatisations.md).
- **Supabase Realtime** : cloche, liste des tickets, Kanban, tableau de bord et « Mon travail » se mettent à jour sans recharger.

## 6. Déploiement

- **Site (Vercel)** : `main` se déploie automatiquement. `vercel.json` réécrit toutes les adresses vers `index.html` (un rechargement sur `/helpdesk` ne donne pas de 404) et pose les **en-têtes de sécurité** (HSTS, CSP, anti-cadre…) : si le projet Supabase change, mettre à jour son adresse dans la CSP. Variables à définir dans Vercel : `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` (clé publishable uniquement).
- **Base** : `npm run db:backup` **puis** `npm run db:push` (applique les migrations par l'API HTTPS ; compatible `supabase db push`). Vérifier ensuite avec `npm run db:test`. `npm run docs:schema` régénère `schema.dbml`.
- **Edge Functions** : `npm run functions:deploy` (ou `npx supabase functions deploy <nom> --use-api`). `verify_jwt: false` (réglé dans `supabase/config.jsonc`) pour les 6 fonctions : chacune vérifie elle-même l'appelant.
- **Réglages à faire dans le tableau de bord Supabase (hors dépôt)** :
  1. *Authentication → Sign In / Providers → Email* : inscription autorisée, **confirmation d'e-mail obligatoire**, mot de passe de 8 caractères minimum.
  2. *Authentication → URL Configuration* : adresse du site dans *Site URL* et *Redirect URLs* (`/**`, plus `http://localhost:5173/**` en local).
  3. *Edge Functions → Secrets* : `ANTHROPIC_API_KEY`, `RESEND_API_KEY`, `EMAIL_FROM` (jamais dans le dépôt).
  4. *Authentication → SMTP* : brancher le service d'envoi de Kwark pour les e-mails d'authentification (le service intégré est limité à quelques e-mails par heure).
  5. Offre Pro : protection contre les mots de passe divulgués (voir [`audit-securite.md`](audit-securite.md)).
- **Créer la première super admin** : *Authentication → Users → Add user → Create new user* (e-mail `@kwark.education`, mot de passe, cocher *Auto Confirm User*), puis dans le *SQL Editor* : `update public.profiles set role = 'super_admin' where email = 'prenom.nom@kwark.education';`. Les comptes suivants se créent depuis Administration.

## 7. Lancer en local

Prérequis : Node.js 20 ou plus.

```bash
npm install
npm run setup          # crée .env en posant 2 questions (jamais committer .env)
npm run dev            # http://localhost:5173
```

| Commande | Rôle |
| --- | --- |
| `npm run build` | Vérifie les types et construit l'app |
| `npm run db:push` | Applique les migrations SQL au projet Supabase (via l'API HTTPS) |
| `npm run db:backup` | Sauvegarde les données (SQL + un CSV par table) dans `backups/` (ignoré par Git), sans les fichiers joints ; **avant chaque migration en production** |
| `npm run db:test` | Teste les règles d'accès (RLS) et la sécurité de la base ; tout est annulé à la fin |
| `npm run docs:schema` | Régénère `docs/schema.dbml` à partir de la base réelle |
| `npm run test:contrastes` | Contrôle les contrastes des deux thèmes |
| `npm run functions:deploy` | Déploie les Edge Functions |
| `npm run test:ux` | Test UX/UI complet (Playwright, 3 tailles d'écran, axe-core), ~25 à 50 min ; première fois : `npx playwright install chromium`. Rapport : [`tests-ux.md`](tests-ux.md) |
| `npm run test:ux:lots` | Tests ciblés par lot (`-- lotA`…`lotJ`, ~1 min chacun) avec les comptes de démonstration |
| `npm run test:socle` | Composants de base (menu, toast, popover, panneau latéral), sans base de données |
| `npm run seed:demo` / `seed:reset` | Crée / efface les données de démonstration (3 projets, 40 tickets, heures sur 8 semaines, comptes `demo.karim`, `demo.lea`, `demo.hugo`) |
| `UX_ONLY=tableau-de-bord npm run test:ux` | Test UX ciblé sur un seul écran (~1 min) |
| `npm run seed:demo -- --purge-projets-test` | Efface d'abord les projets qui ne sont pas des projets de démonstration |
| `npx supabase db push --remote` | Alternative officielle si la connexion Postgres directe est possible |
| `npm run audit:securite` | En-têtes HTTP, CSP, connexion et temps réel sur le site en ligne |

Les comptes de démonstration sont créés sans e-mail ; leur mot de passe est **généré** et écrit seulement dans `demo-identifiants.local` (ignoré par Git). `seed:reset` n'efface que ce que le script a créé : jamais les vrais comptes.

Arborescence : `src/` (application React), `supabase/migrations/` (tables, RLS), `supabase/functions/` (Edge Functions), `supabase/tests/` (tests SQL), `scripts/` (outils), `docs/` (documentation).

## 8. Fonctionnement détaillé de quelques modules

- **Helpdesk public et notifications** : `/helpdesk` est accessible sans compte ; le formulaire passe par `submit-helpdesk` (publique, elle fait elle-même toutes les vérifications : champ piège, limite de 5 demandes par heure et par e-mail, case RGPD obligatoire). Le visiteur ne lit jamais la base. Chaque nouveau ticket crée une notification (trigger SQL) pour les membres du projet et les super admins. Un collaborateur connecté qui utilise `/helpdesk` voit nom et e-mail préremplis et retrouve sa demande dans « Mes demandes ».
- **Tri par l'IA** : chaque demande lance `triage-ticket` en arrière-plan (si l'analyse échoue, le ticket existe quand même ; bouton « Relancer l'analyse »). L'encadré « Suggestion de l'IA » de la fiche ticket propose Valider, Modifier ou Ignorer ; valider une suggestion n'envoie jamais d'e-mail. Nouvelle clé : `npx supabase secrets set ANTHROPIC_API_KEY=...` ou tableau de bord Supabase.
- **Feuilles de temps** : trois vues Jour / Semaine / Mois (vue et date dans l'adresse, vue mémorisée par personne). Règles dans la base (`time_entries`) : pas de 15 minutes, 24 h maximum par personne et par jour (somme de toutes les saisies), pas de saisie sur un projet archivé, chacun ne lit et ne modifie que ses heures (les super admins lisent tout, sans rien modifier). « Feuilles de l'équipe » (super admins) : filtres, détail, export CSV (séparateur `;`, UTF-8 avec BOM).
- **Tableau de bord** : chiffres calculés par la base (`get_dashboard`, `security invoker`) avec les droits de la personne connectée ; un membre ne voit que ses projets et ses heures ; indicateurs expliqués dans [`dashboard.md`](dashboard.md).
- **E-mails** : voir § 5. Fiche ticket : « Note interne / Réponse au demandeur (e-mail) » ; une réponse déjà envoyée n'est plus modifiable.
- **Automatisations** : Administration → Automatisations : bouton « Lancer maintenant » et journal des exécutions.
- **Corbeille** : un ticket supprimé reste 30 jours (invisible partout), restaurable par l'équipe du projet, purgé ensuite par la tâche de nuit ou par une super admin.

## 9. Points de vigilance

- **Aucune clé dans le code ni dans un commit.** Gitleaks passe sur tout l'historique ([`securite-secrets.md`](securite-secrets.md)). `backups/` contient des données personnelles : ne jamais le publier.
- **Migrations additives**, précédées de `npm run db:backup`. Les fonctions SQL nouvelles sont exécutables par défaut : retirer le droit ou contrôler l'appelant (le test `m18_audit_securite.sql` signale les oublis).
- **Resend sans domaine vérifié** : seuls les e-mails au propriétaire du compte partent ; **e-mails d'authentification limités** (service intégré de Supabase). À régler avant d'ouvrir à toute l'équipe.
- **Formulaire public sans captcha** (assumé, limite par e-mail et champ piège ; captcha prévu en V2) et **mots de passe divulgués non vérifiés** (offre Pro) : [`audit-securite.md`](audit-securite.md).
- **Offres payantes** Supabase (Pro) et Vercel à vérifier avant la mise en production ; **rotation des clés** à la passation.
- **Domaine** `kboard.kwark.education` à créer avec le service informatique (puis *Site URL*, *Redirect URLs*, `APP_URL`).
- Limites fonctionnelles connues et suite prévue : [`roadmap-v2.md`](roadmap-v2.md) (pas de statut « En attente », pas d'étiquettes, import des réunions Outlook, nouveau logo).
- Le navigateur de test est Chromium : un essai sur de vrais téléphones et sur Safari reste à faire ([`tests-ux.md`](tests-ux.md)).

## 10. Contacts

- **Conception et développement** : Soukaina Boukouah, pôle IT de Kwark Éducation (projet fil rouge du Bootcamp Vibe Coding, Lion).
- **Accès, domaine, e-mails d'envoi, offres payantes** : service informatique de Kwark Éducation : technical@kwark.education.
- **Fournisseurs** : Supabase, Vercel, Resend, Anthropic (consoles respectives ; les comptes appartiennent à Kwark une fois la passation faite).
