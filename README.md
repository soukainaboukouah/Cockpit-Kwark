# KBoard

Application web de helpdesk et de pilotage de projets, réservée aux équipes de **Kwark Éducation**.
Les comptes sont réservés aux adresses `@kwark.education` : soit invités par une super admin (Administration), soit
créés par la personne elle-même sur `/inscription` (confirmation par e-mail obligatoire, rôle **collaborateur** par défaut ;
seule une super admin change ensuite un rôle). Trois rôles : `super_admin`, `membre`, `collaborateur`.

## Documentation

| Document | Contenu |
| --- | --- |
| [`CLAUDE.md`](CLAUDE.md) | Règles du projet et avancement détaillé étape par étape (M0 à M11) |
| [`docs/data-model.md`](docs/data-model.md) · [`docs/schema.dbml`](docs/schema.dbml) | Tables, relations et règles d'accès (RLS) ; schéma importable dans dbdiagram.io |
| [`docs/roles.md`](docs/roles.md) | Ce que chaque rôle voit et peut faire, avec le test qui le prouve |
| [`docs/automatisations.md`](docs/automatisations.md) | Flux automatiques (helpdesk, e-mails, relance) avec schémas, et limites connues |
| [`docs/rgpd.md`](docs/rgpd.md) | Registre des données personnelles, finalités, durées, sous-traitants |
| [`docs/securite-secrets.md`](docs/securite-secrets.md) | Rapport gitleaks sur tout l'historique Git |
| [`docs/accessibilite.md`](docs/accessibilite.md) · [`docs/design-system.md`](docs/design-system.md) | Contrastes WCAG AA et système de design |
| [`docs/dashboard.md`](docs/dashboard.md) | Indicateurs et graphiques du tableau de bord |
| [`docs/tests-ux.md`](docs/tests-ux.md) | Rapport du test UX/UI complet (navigateur réel, 3 tailles, axe-core) |
| [`docs/roadmap-v2.md`](docs/roadmap-v2.md) | Ce qui reste à construire (V2) |

## Stack

- **Front** : React + Vite + TypeScript + Tailwind CSS
- **Design** : tokens Kwark dans `src/index.css`, composants dans `src/components/ui/`, icônes lucide-react ; vitrine sur `/design-system` (réservée aux super admins) ; démarche et choix dans `docs/design-system.md`
- **Back** : Supabase (Auth, Postgres avec RLS, Edge Functions)
- **Base de données** : migrations SQL versionnées dans `supabase/migrations`

## Installation

Prérequis : Node.js 20 ou plus.

```bash
npm install
npm run setup          # crée le fichier .env en posant 2 questions (jamais committer .env)
npm run dev            # http://localhost:5173
```

## Commandes utiles

| Commande | Rôle |
| --- | --- |
| `npm run dev` | Lance l'app en local |
| `npm run build` | Vérifie les types et construit l'app |
| `npm run db:push` | Applique les migrations SQL au projet Supabase (via l'API HTTPS) |
| `npm run db:backup` | Sauvegarde les données (SQL + un CSV par table) dans `backups/` (ignoré par Git) ; à lancer **avant chaque migration en production** |
| `npm run docs:schema` | Régénère `docs/schema.dbml` à partir de la base réelle (à relancer après chaque migration) |
| `npm run db:test` | Teste les règles d'accès (RLS) sur le projet ; tout est annulé à la fin |
| `npm run functions:deploy` | Déploie les Edge Functions |
| `npm run test:ux` | Test UX/UI complet dans un vrai navigateur (Playwright, 3 tailles d'écran, axe-core). Première fois : `npx playwright install chromium`. Dure ~25 min, supprime ses comptes de test. Rapport : `docs/tests-ux.md` |
| `npm run test:socle` | Test des composants de base (menu, toast, popover, panneau latéral) dans un vrai navigateur : clavier, focus, axe-core, 3 tailles d'écran. Sans connexion ni base de données, ~30 s. Captures : `docs/captures/socle/` |
| `npm run test:ux:lots` | Tests ciblés par lot (liste des tickets, corbeille…) avec les comptes de démonstration ; `-- lotA` pour un seul lot (~1 min chacun). Prérequis : `npm run seed:demo` |
| `UX_ONLY=tableau-de-bord npm run test:ux` | Test UX ciblé sur l'écran Tableau de bord seulement (~1 min) |
| `npm run seed:demo` | Crée les données de démonstration (3 projets, 40 tickets, heures…) ; relançable. Option `-- --purge-projets-test` : supprime d'abord les projets qui ne sont pas des projets de démo |
| `npm run seed:reset` | Efface toutes les données de démonstration |
| `npx supabase db push --remote` | Alternative officielle si la connexion Postgres directe est possible |

## Mise en ligne (Vercel)

`main` est déployé automatiquement sur Vercel. Le fichier `vercel.json` renvoie toutes les adresses
vers l'application : un rechargement direct sur `/helpdesk` ne donne donc pas de 404.
Dans Vercel (*Settings → Environment Variables*), définir `VITE_SUPABASE_URL` et
`VITE_SUPABASE_ANON_KEY` (clé *publishable* uniquement, jamais la clé secrète).
Dans Supabase (*Authentication → URL Configuration*), ajouter l'adresse Vercel dans *Site URL*
(ou *Redirect URLs* avec `/**`) pour que les liens d'invitation et de mot de passe oublié fonctionnent en ligne.

## Helpdesk public et notifications (M3)

- `/helpdesk` est accessible **sans compte**. Le formulaire passe par l'Edge Function `submit-helpdesk`
  (publique, elle fait elle-même toutes les vérifications) : le visiteur ne lit jamais la base.
  Limite : 5 demandes par heure et par adresse e-mail, champ piège anti-robots, case RGPD obligatoire.
- Déployer la fonction : `npx supabase functions deploy submit-helpdesk --use-api` (la configuration
  `verify_jwt: false` est dans `supabase/config.jsonc`).
- Chaque nouveau ticket helpdesk crée une notification (trigger SQL) pour les membres du projet et les
  super admins ; la cloche se met à jour en temps réel (Supabase Realtime).

## Tri des tickets par l'IA (M4)

- Chaque nouvelle demande du helpdesk lance l'Edge Function `triage-ticket` (en arrière-plan : si l'analyse
  échoue, le ticket existe quand même). Elle interroge Claude Sonnet 5.5 (`claude-sonnet-5-5`) et **propose**
  une catégorie, une priorité, une justification et un brouillon de réponse. L'IA ne modifie jamais le
  ticket seule : une personne de l'équipe clique sur Valider, Modifier ou Ignorer.
- La clé Anthropic est le secret Supabase `ANTHROPIC_API_KEY` (jamais dans le code). Ajout ou changement :
  `npx supabase secrets set ANTHROPIC_API_KEY=...` ou tableau de bord Supabase → Edge Functions → Secrets.
- Déployer : `npx supabase functions deploy triage-ticket --use-api` (puis `submit-helpdesk` si elle change).
- Chaque analyse est écrite dans `agent_logs` (durée, jetons, coût estimé) ; la page **Journal de l'IA**
  (super admins) l'affiche avec le total du mois. Le coût est une estimation (2 $ / million de jetons
  en entrée, 10 $ / million en sortie) : la facture d'Anthropic fait foi.

## Feuilles de temps (M5)

- **Ma feuille de temps** (`/feuille-de-temps`, tous les rôles) : trois vues avec la même barre de navigation
  (bascule **Jour / Semaine / Mois** mémorisée par personne, précédent / Aujourd'hui / suivant, calendrier pour aller
  à une date). La vue et la date sont dans l'adresse (`?vue=mois&date=2026-12-16`) : on peut copier le lien.
  - **Semaine** : une grille (lundi → dimanche). Une ligne = un projet, un ticket ou « Hors projet » avec un libellé
    libre (Réunion, Formation…). On tape des heures (`1,5`, `1h30`, `45 min`), par pas de 15 minutes ; chaque case
    s'enregistre toute seule quand on la quitte. Les colonnes « Projet / activité » et « Total » restent visibles
    quand on fait défiler. Une case qui contient plusieurs saisies affiche leur total : un clic ouvre le détail
    (modifier, supprimer, **+ Ajouter**). Un clic sur l'en-tête d'un jour ouvre la vue Jour.
  - **Jour** : la liste des saisies de la journée (heure de début facultative, durée, type d'activité, libellé, projet ou
    ticket, commentaire), **+ Ajouter une activité** autant de fois que nécessaire, modification et suppression de
    chaque saisie, et le total du jour face à l'objectif du jour (objectif de la semaine de « Mon profil » ÷ 5).
  - **Mois** : un calendrier avec le total de chaque jour et son état écrit (Complet / Partiel / Vide), le total du mois
    et la répartition par type d'activité. Un clic sur un jour ouvre la vue Jour, un clic sur « S51 » la vue Semaine.
  - **Exporter en CSV** : exporte la période affichée (le jour, la semaine ou le mois), séparateur `;`, UTF-8 avec BOM.
- **Feuilles de l'équipe** (`/feuilles-equipe`, super admins, lecture seule) : une ligne par personne, filtres
  personne et projet, détail au clic, bouton **Exporter en CSV** (séparateur `;`, UTF-8 avec BOM : s'ouvre
  correctement dans Excel en français ; l'export respecte les filtres).
- Les règles sont dans la base (`time_entries`) : pas de 15 minutes, 24 h maximum par personne et par jour (somme de toutes
  les saisies du jour, même sur une même case), pas de saisie sur un projet
  archivé, chacun ne lit et ne modifie que ses heures (les super admins lisent tout, sans rien modifier).
  Tests : `supabase/tests/m5_feuilles_de_temps.sql`, `supabase/tests/m17_feuille_temps_vues.sql` (`npm run db:test`),
  `npm run test:ux:lots -- lotI`.

## Tableau de bord et données de démo (M6)

- **Tableau de bord** (`/tableau-de-bord`, membres et super admins) : 5 indicateurs (tickets ouverts, nouvelles demandes
  de la semaine, urgents, bloqués, heures du mois), 3 graphiques (tickets ouverts par projet, heures par projet,
  tickets créés et résolus par semaine), filtre par projet, mise à jour en direct. Les chiffres sont calculés par la
  base (fonction `get_dashboard`) **avec les droits de la personne connectée** : un membre ne voit que ses projets et
  ses propres heures ; les collaborateurs n'y ont pas accès. Explications de chaque indicateur : `docs/dashboard.md`.
- **Données de démo** : `npm run seed:demo` crée 3 projets (GoodGrades, MetaKwark, Kwark LMS), 3 comptes fictifs
  (`demo.karim`, `demo.lea`, `demo.hugo` @kwark.education, créés sans envoyer d'e-mail), 40 tickets sur 8 semaines,
  des commentaires, des suggestions de l'IA et 8 semaines d'heures. Il a besoin de `SUPABASE_PROJECT_REF` et
  `SUPABASE_ACCESS_TOKEN` dans `.env`. Le mot de passe des comptes de démo est **généré** et écrit seulement dans
  `demo-identifiants.local` (fichier ignoré par Git, jamais dans le code). `npm run seed:reset` efface tout ce que le
  script a créé. Les deux vrais comptes ne sont jamais modifiés.
- Tests : `supabase/tests/m6_tableau_de_bord.sql` (`npm run db:test`) et `UX_ONLY=tableau-de-bord npm run test:ux`.

## Mise en route du projet Supabase (une seule fois)

Dans le tableau de bord Supabase :

1. **Authentication → Sign In / Providers** : désactiver *Allow new users to sign up*.
2. **Authentication → URL Configuration** : *Site URL* = l'adresse de l'app
   (`http://localhost:5173` en local) et ajouter `http://localhost:5173/**` dans *Redirect URLs*
   (plus l'adresse de production quand l'app sera en ligne).
3. **E-mails** : pour l'instant, service d'e-mails intégré de Supabase (limité : 2 e-mails par heure,
   et uniquement vers les membres de l'équipe de l'organisation Supabase). Prévu ensuite :
   brancher le service d'envoi de Kwark dans **Authentication → Emails → SMTP Settings**.
4. Créer le premier compte super admin (voir ci-dessous).

### Créer la première super admin

1. **Authentication → Users → Add user → Create new user** : e-mail `@kwark.education`,
   mot de passe, cocher *Auto Confirm User*.
2. **SQL Editor** :
   ```sql
   update public.profiles set role = 'super_admin' where email = 'prenom.nom@kwark.education';
   ```
3. Se connecter à l'app : le menu *Administration* apparaît. Les comptes suivants se créent depuis cet écran.

## Arborescence

```
src/                    application React
supabase/migrations/    migrations SQL (tables, RLS)
supabase/functions/     Edge Functions (code serveur, ex. invite-user)
supabase/tests/         tests SQL des règles d'accès
scripts/                scripts utilitaires
```

## E-mails (M7)
- Edge Function `send-email` + adaptateur `supabase/functions/_shared/email.ts` (aujourd'hui **Resend** ; changer de service = ajouter une classe
  et régler le secret `EMAIL_PROVIDER`). Secrets Supabase : `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL` (facultatif).
- Trois e-mails : accusé de réception d'une demande helpdesk, réponse au demandeur (depuis la fiche ticket, « Note interne / Réponse au
  demandeur »), assignation. Un envoi qui échoue ne bloque rien : il est journalisé dans `email_logs`.
- Limite : sans domaine vérifié chez Resend, seuls les e-mails destinés au propriétaire du compte Resend partent (voir `docs/automatisations.md`).

## Mon travail (M8)
Page d'arrivée des membres et super admins (`/mon-travail`) : mes tickets en mini-Kanban (glisser-déposer souris et clavier), demandes à traiter,
heures de la semaine sur 35 h. Le collaborateur arrive toujours sur Helpdesk.

## Automatisations (M11)
Chaque vendredi à 16 h (heure de Paris), `pg_cron` relance par notification et e-mail les personnes dont la feuille de temps compte moins de 35 h.
Administration → **Automatisations** : bouton « Lancer maintenant » et journal des exécutions. Détails et schéma : `docs/automatisations.md`.

## Réglages à faire dans le tableau de bord Supabase (hors dépôt)
- *Authentication → Sign In / Providers → Email* : inscription autorisée, confirmation d'e-mail obligatoire, mot de passe de 8 caractères minimum.
- *Authentication → URL Configuration* : adresse Vercel dans *Site URL* et *Redirect URLs* (`/**`).
- *Edge Functions → Secrets* : `ANTHROPIC_API_KEY`, `RESEND_API_KEY` (jamais dans le dépôt).
- Pour un envoi d'e-mails d'authentification plus fiable que le service intégré (limité) : *Authentication → SMTP*.
