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
| `npx supabase db push --remote` | Alternative officielle si la connexion Postgres directe est possible |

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
