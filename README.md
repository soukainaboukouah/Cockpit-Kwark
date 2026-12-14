# Cockpit Kwark

Application web de helpdesk et de pilotage de projets, réservée aux équipes de **Kwark Éducation**.
Les comptes sont créés uniquement par une super admin, pour des adresses `@kwark.education`.

## Stack

- **Front** : React + Vite + TypeScript + Tailwind CSS
- **Back** : Supabase (Auth, Postgres avec RLS, Edge Functions)
- **Base de données** : migrations SQL versionnées dans `supabase/migrations`

## Installation

Prérequis : Node.js 20 ou plus.

```bash
npm install
cp .env.example .env   # puis remplir les valeurs (jamais committer .env)
npm run dev            # http://localhost:5173
```

## Commandes utiles

| Commande | Rôle |
| --- | --- |
| `npm run dev` | Lance l'app en local |
| `npm run build` | Vérifie les types et construit l'app |
| `npm run db:push` | Applique les migrations SQL au projet Supabase (via l'API HTTPS) |
| `npm run functions:deploy` | Déploie les Edge Functions |
| `npx supabase db push --remote` | Alternative officielle si la connexion Postgres directe est possible |

## Arborescence

```
src/                    application React
supabase/migrations/    migrations SQL (tables, RLS)
supabase/functions/     Edge Functions (code serveur)
scripts/                scripts utilitaires
```
