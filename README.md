# KBoard

KBoard réunit en un seul outil le ticketing, le support et les feuilles de temps du pôle IT de Kwark, pour remplacer Jira et Tempo, avec un helpdesk public pour les formateurs et étudiants de GoodGrades et MetaKwark.

## 🔗 Accès

- **App en ligne** : https://cockpit-kwark.vercel.app (domaine personnalisé `kboard.kwark.education` prévu avec le service informatique de Kwark)
- **Formulaire de support public** : https://cockpit-kwark.vercel.app/helpdesk
- **Comptes de test** : un par rôle (super admin, membre, collaborateur), fournis au jury le jour de la soutenance. Aucun mot de passe dans ce dépôt.

Les comptes sont réservés aux adresses `@kwark.education` : invités par une super admin (Administration) ou créés par la personne sur `/inscription` (confirmation par e-mail obligatoire, rôle collaborateur par défaut ; seule une super admin change un rôle).

## 🛠️ Stack

| Rôle | Technologies |
| --- | --- |
| **Front** | React, Vite, TypeScript, Tailwind CSS, React Router, `@dnd-kit` (glisser-déposer), icônes lucide-react ; design system Kwark (`src/components/ui/`, vitrine `/design-system`) |
| **Base et authentification** | Supabase : PostgreSQL avec sécurité par ligne (RLS) sur toutes les tables, Auth, Realtime |
| **Logique serveur** | Supabase Edge Functions (Deno) et fonctions SQL ; migrations versionnées dans `supabase/migrations` |
| **IA** | API Claude (Anthropic), modèle `claude-sonnet-5-5` : tri des demandes du helpdesk |
| **E-mails** | Resend, derrière un adaptateur (changer de service = une classe à ajouter) |
| **Tâches planifiées** | `pg_cron` + `pg_net` : relance des feuilles de temps (vendredi 16 h), purge de la corbeille |
| **Hébergement** | Vercel (site, déployé depuis `main`), Supabase (base, comptes, fonctions) |
| **Tests** | Playwright + axe-core (UX/UI et accessibilité WCAG AA), tests SQL des règles d'accès, gitleaks, npm audit |

## ✨ Fonctionnalités principales

- **Mon travail** : page d'arrivée des membres : mes tickets en Kanban ou en liste, demandes à traiter, heures de la semaine.
- **Projets** : cartes de projets, Kanban (glisser-déposer souris et clavier) et backlog façon Jira, filtres dans l'adresse.
- **Liste des tickets** : vues prêtes à l'emploi, tri par colonne, statut et assigné modifiables sur place, actions groupées.
- **Fiche ticket** : type, échéance, temps prévu, commentaires, notes internes, historique, temps passé.
- **Helpdesk public** : formulaire sans compte, consentement RGPD, anti-robots, limite de 5 demandes par heure et par e-mail.
- **Tri par l'IA** (API Claude) : catégorie, priorité et brouillon de réponse proposés pour chaque demande ; une personne valide, l'IA ne modifie jamais un ticket seule ; journal des analyses et des coûts.
- **E-mails automatiques** : accusé de réception, réponse au demandeur depuis la fiche, assignation, relance de la feuille de temps.
- **Feuilles de temps** : vues Jour, Semaine et Mois, types d'activité, objectif hebdomadaire, export CSV ; vue d'équipe pour les super admins.
- **Tableau de bord** en temps réel : indicateurs et graphiques calculés par la base selon les droits de chacun.
- **Corbeille** des tickets (30 jours), **Signaler** (bouton de retour sur la plateforme), **Mon profil** (préférences, objectif d'heures, page d'arrivée).
- **Rôles** : super admin (tout + Administration), membre (ses projets, tickets, heures), collaborateur (helpdesk, ses demandes, ses heures).

## 🚀 Installation en local

Prérequis : Node.js 20 ou plus.

```bash
npm install
npm run setup          # crée le fichier .env en posant 2 questions (jamais committer .env)
npm run dev            # http://localhost:5173
```

Données de démonstration (3 comptes fictifs, 3 projets, 40 tickets) : `npm run seed:demo`. Toutes les commandes (tests, base, sauvegarde) : [`docs/DOCS.md`](docs/DOCS.md#7-lancer-en-local).

## 🔑 Variables d'environnement

À partir de [`.env.example`](.env.example) (le fichier `.env` est ignoré par Git).

| Variable | Usage |
| --- | --- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Application (clé publique seulement) |
| `SUPABASE_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` | Outils d'administration, jamais dans le navigateur |
| `ANTHROPIC_API_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL` | **Secrets Supabase uniquement** (Edge Functions → Secrets), jamais dans le code ni dans `.env` |

**Aucune clé secrète dans le code ni dans un commit** : vérifié par gitleaks sur tout l'historique ([`docs/securite-secrets.md`](docs/securite-secrets.md)).

## ☁️ Déploiement

- **Site** : Vercel, depuis `main` (déploiement automatique). `vercel.json` réécrit les adresses vers l'application et pose les en-têtes de sécurité. Variables Vercel : `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
- **Base** : `npm run db:backup` puis `npm run db:push` (migrations SQL versionnées, jamais de modification manuelle), puis `npm run db:test`.
- **Edge Functions** : `npm run functions:deploy`. Les secrets se règlent dans le tableau de bord Supabase.
- Réglages Supabase hors dépôt (inscription, URL de redirection, SMTP) et création de la première super admin : [`docs/DOCS.md`](docs/DOCS.md#6-déploiement).

## 📚 Documentation

| Document | Contenu |
| --- | --- |
| [`docs/DOCS.md`](docs/DOCS.md) | Documentation technique de passation : stack, données, variables, intégrations, déploiement, points de vigilance |
| [`docs/audit-securite.md`](docs/audit-securite.md) | Audit de sécurité (Claude Code) : contrôles, alertes corrigées avant / après, failles assumées |
| [`docs/securite-secrets.md`](docs/securite-secrets.md) | Rapport gitleaks sur tout l'historique Git |
| [`docs/schema.dbml`](docs/schema.dbml) · [`docs/data-model.md`](docs/data-model.md) | Schéma (importable dans dbdiagram.io), tables, relations et règles d'accès (RLS) |
| [`docs/roles.md`](docs/roles.md) | Ce que chaque rôle voit et peut faire, avec le test qui le prouve |
| [`docs/automatisations.md`](docs/automatisations.md) | Flux automatiques (helpdesk, e-mails, relance) avec schémas, et limites connues |
| [`docs/rgpd.md`](docs/rgpd.md) | Registre des données personnelles, finalités, durées, sous-traitants |
| [`docs/accessibilite.md`](docs/accessibilite.md) · [`docs/design-system.md`](docs/design-system.md) | Contrastes WCAG AA et système de design |
| [`docs/dashboard.md`](docs/dashboard.md) | Indicateurs et graphiques du tableau de bord |
| [`docs/tests-ux.md`](docs/tests-ux.md) | Rapports des tests UX/UI (navigateur réel, 3 tailles, axe-core) |
| [`docs/roadmap-v2.md`](docs/roadmap-v2.md) | Ce qui reste à construire (V2) |
| [`CLAUDE.md`](CLAUDE.md) | Règles du projet et avancement détaillé, étape par étape |

## 👤 Auteur

Soukaina Boukouah · Projet fil rouge Bootcamp Vibe Coding, Lion.
