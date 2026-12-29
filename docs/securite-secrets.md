# Rapport d'analyse des secrets (gitleaks)

Date : 17 décembre 2026. Outil : **gitleaks 8.18.4**, règles par défaut, valeurs masquées (`--redact`).
Ce rapport complète l'[audit de sécurité](audit-securite.md) (qui le cite dans son tableau des contrôles) ; la partie « données personnelles » est dans [`rgpd.md`](rgpd.md).

| Analyse | Commande | Résultat |
| --- | --- | --- |
| Tout l'historique Git, toutes les branches (198 commits ; gitleaks en journalise 166 : ceux qui portent des modifications de fichiers, les fusions n'en portent pas) | `gitleaks detect --source . --log-opts="--all" --redact` | **0 fuite** |
| Fichiers suivis par Git (état actuel) | `gitleaks detect --source . --no-git --redact` | **0 fuite** dans les fichiers suivis |
| Valeurs réelles : jeton d'accès Supabase, mot de passe de la base, mot de passe des comptes de démonstration | `git log --all --oneline -S"<valeur>"` | **0 commit** ne les contient |
| Dépendances | `npm audit` | **0 vulnérabilité** |

Évolution depuis la dernière analyse (16 décembre 2026 : 111 commits, 0 fuite) : 87 commits de plus (feuille de temps en trois vues, backlog, « Mon profil », renommage KBoard, audit), toujours **0 fuite**.

Précisions :

- L'analyse du dossier de travail sans Git signale 243 éléments, **tous dans `backups/`** : ce dossier contient les sauvegardes de données
  (identifiants et contenus de tickets), il est **ignoré par Git** (`.gitignore`) et n'est jamais publié. Ce sont des faux positifs sur des données, pas des clés ; aucun autre dossier n'est concerné.
- `.env`, `demo-identifiants.local` et `backups/` sont bien ignorés (`git check-ignore`). `.env.example` ne contient aucune valeur réelle.
- La clé « publishable » de Supabase est publique par conception (elle est dans le code du navigateur) ; elle ne donne que les droits d'un visiteur, bornés par la RLS. Les clés Anthropic et Resend n'existent que comme **secrets Supabase** ; la clé « service role » n'existe que côté serveur (Edge Functions).
- Le mot de passe des comptes de démonstration est généré et vit seulement dans `demo-identifiants.local` (ignoré par Git) ; il est fourni au jury de vive voix, jamais dans le dépôt.

Relancer l'analyse : installer gitleaks puis `gitleaks detect --source . --log-opts="--all" --redact` (suite complète : § 7 de l'[audit](audit-securite.md)).

## Limite connue : pas d'antivirus sur les pièces jointes

Les fichiers joints ne sont pas analysés. Protections en place : bucket privé, URL signées de courte durée, 10 Mo maximum, types limités (PDF, images, Word, Excel), SVG refusé. Ne pas ouvrir un fichier d'un expéditeur inconnu sans le vérifier.
