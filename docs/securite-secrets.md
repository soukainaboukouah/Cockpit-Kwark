# Rapport d'analyse des secrets (gitleaks)

Date : 16 décembre 2026. Outil : **gitleaks 8.18.4**, règles par défaut, valeurs masquées (`--redact`).

| Analyse | Commande | Résultat |
| --- | --- | --- |
| Tout l'historique Git (toutes les branches, 111 commits analysés) | `gitleaks detect --source . --log-opts="--all"` | **0 fuite** |
| Fichiers suivis par Git (état actuel) | `gitleaks detect --source . --no-git` | **0 fuite** dans les fichiers suivis |

Précisions :

- L'analyse du dossier de travail sans Git signale 75 éléments, **tous dans `backups/`** : ce dossier contient les sauvegardes de données
  (identifiants et contenus de tickets), il est **ignoré par Git** (`.gitignore`) et n'est jamais publié. Ce sont des faux positifs sur des données, pas des clés.
- Contrôle complémentaire : la valeur réelle du jeton d'accès Supabase, du mot de passe de la base, de la clé publique et du mot de passe des comptes
  de démonstration a été cherchée dans tout l'historique (`git log --all -S<valeur>`) : **0 commit** ne la contient.
- `.env`, `demo-identifiants.local` et `backups/` sont bien ignorés (`git check-ignore`). `.env.example` ne contient aucune valeur réelle.
- Les clés Anthropic et Resend n'existent que comme **secrets Supabase** ; la clé « service role » n'existe que côté serveur (Edge Functions).

Relancer l'analyse : installer gitleaks puis `gitleaks detect --source . --log-opts="--all" --redact`.
