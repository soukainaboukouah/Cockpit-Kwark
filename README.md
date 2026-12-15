# Cockpit Kwark

Application web de helpdesk et de pilotage de projets, réservée aux équipes de **Kwark Éducation**.
Les comptes sont créés uniquement par une super admin, pour des adresses `@kwark.education`.

## Stack

- **Front** : React + Vite + TypeScript + Tailwind CSS
- **Design** : tokens Kwark dans `src/index.css`, composants dans `src/components/ui/`, icônes lucide-react ; vitrine sur `/design-system` (une fois connecté·e)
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
| `npm run db:test` | Teste les règles d'accès (RLS) sur le projet ; tout est annulé à la fin |
| `npm run functions:deploy` | Déploie les Edge Functions |
| `npm run test:ux` | Test UX/UI complet dans un vrai navigateur (Playwright, 3 tailles d'écran, axe-core). Première fois : `npx playwright install chromium`. Dure ~25 min, supprime ses comptes de test. Rapport : `docs/tests-ux.md` |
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

- **Ma feuille de temps** (`/feuille-de-temps`, tous les rôles) : une grille par semaine (lundi → dimanche). Une ligne = un
  projet, un ticket ou « Hors projet » avec un libellé libre (Réunion, Formation…). On tape des heures (`1,5`, `1h30`,
  `45 min`), par pas de 15 minutes ; chaque case s'enregistre toute seule quand on la quitte, et une erreur s'affiche
  sous la case concernée.
- **Feuilles de l'équipe** (`/feuilles-equipe`, super admins, lecture seule) : une ligne par personne, filtres
  personne et projet, détail au clic, bouton **Exporter en CSV** (séparateur `;`, UTF-8 avec BOM : s'ouvre
  correctement dans Excel en français ; l'export respecte les filtres).
- Les règles sont dans la base (`time_entries`) : 24 h maximum par personne et par jour, pas de saisie sur un projet
  archivé, chacun ne lit et ne modifie que ses heures (les super admins lisent tout, sans rien modifier).
  Tests : `supabase/tests/m5_feuilles_de_temps.sql` (`npm run db:test`).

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
