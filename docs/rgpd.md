# Registre des traitements de données personnelles (RGPD)

Responsable de traitement : Kwark Éducation. Application interne « KBoard ». Hébergement : Supabase (base, comptes, fonctions, région
UE – Paris) et Vercel (site). La page publique **« Mentions RGPD »** (`/mentions-rgpd`) résume ce registre pour les demandeurs.

| Donnée | Finalité | Base légale | Durée de conservation | Qui y a accès |
| --- | --- | --- | --- | --- |
| **Compte** : nom, adresse `@kwark.education`, rôle, date de création | Authentification, droits d'accès | Intérêt légitime (outil interne) / contrat de travail | Tant que la personne travaille chez Kwark ; suppression du compte à son départ | La personne ; les super admins ; un membre voit nom et e-mail des personnes de ses projets |
| **Mot de passe** | Authentification | Intérêt légitime | Stocké **haché** par Supabase Auth, jamais lisible, jamais exporté (ni dans les sauvegardes) | Personne |
| **Demandes helpdesk** : nom, e-mail, titre, description du demandeur, date de consentement | Traiter la demande et répondre | **Consentement** (case obligatoire, preuve `tickets.consent_at`) | Le temps du traitement puis règles de Kwark (à fixer : 12 mois après clôture recommandés) | Équipe du projet et super admins ; le demandeur connecté voit ses propres demandes |
| **Commentaires de ticket**, notes internes | Suivi du travail | Intérêt légitime | Avec le ticket | Équipe du projet ; **notes internes jamais visibles par un collaborateur** |
| **Heures** : jour, durée, projet, ticket, libellé, commentaire | Suivi du temps passé | Intérêt légitime / obligations de l'employeur | Selon la politique RH de Kwark | La personne ; super admins en lecture seule |
| **Pièces jointes** : fichiers et liens ajoutés aux tickets | Traiter la demande | Intérêt légitime | Avec le ticket ; fichier effacé la nuit qui suit sa suppression définitive | Personnes qui lisent le ticket ; ceux des notes internes : équipe seulement |
| **Validation des semaines** : état, commentaires, auteur de la décision | Suivi du temps passé | Intérêt légitime / obligations de l'employeur | Comme les heures | La personne ; super admins |
| **Notifications** | Informer (nouvelle demande, assignation, relance) | Intérêt légitime | Avec le compte | La personne seule |
| **Journal des e-mails** : type, destinataire, objet, statut, erreur | Prouver l'envoi, diagnostiquer un échec | Intérêt légitime | À purger au-delà de 12 mois (à planifier) | Super admins |
| **Journal de l'IA** : modèle, version du prompt, durée, jetons, coût, erreur nettoyée | Suivre coût et fiabilité | Intérêt légitime | Illimitée aujourd'hui (aucun contenu de demande) | Super admins |
| **Journal des automatisations** : date, tâche, résultat, nombre d'e-mails | Traçabilité | Intérêt légitime | Illimitée aujourd'hui (aucune donnée personnelle) | Super admins |
| **Heures et clients** (V2) | Facturation, reporting | Intérêt légitime | À définir lors de l'ajout (voir `roadmap-v2.md`) | À définir |

## Données envoyées à des sous-traitants

- **API de l'IA (Anthropic)** pour trier les demandes helpdesk. Envoyés : nom du projet, **nom du demandeur**, titre et description de la demande
  (encadrés par `<demande>` et traités comme des données). **Jamais envoyés : l'adresse e-mail, le numéro de téléphone, le rôle, les heures,
  les autres tickets.** Le nom sert à la formule d'appel du brouillon ; il pourrait être réduit au prénom (amélioration possible). La clé
  est un secret Supabase (`ANTHROPIC_API_KEY`), jamais dans le code. `agent_logs` ne contient ni titre, ni description, ni nom (erreurs nettoyées par `scrub`).
- **E-mails (Resend)** : adresse du destinataire, objet et corps du message. Le destinataire est relu en base côté serveur (jamais fourni par le navigateur).
- **Supabase (comptes et données)** et **Vercel (site)** : hébergement.

## Mesures de sécurité

- Accès par rôles appliqués par la base (RLS), voir [`roles.md`](roles.md) ; secrets uniquement en variables d'environnement ou secrets Supabase ;
  analyse **gitleaks** de tout l'historique Git : aucun secret (rapport : `docs/securite-secrets.md`) ; audit de sécurité complet : `docs/audit-securite.md`.
- Comptes limités à `@kwark.education` (client, fonction serveur, trigger de base). Les visiteurs n'ont aucun droit direct sur les tables.
- Sauvegardes (`npm run db:backup`) : dossier local ignoré par Git, **jamais publié** (données personnelles).
- Droits des personnes (accès, rectification, effacement) : demande à la super admin, qui peut corriger un profil ; l'effacement d'un compte
  supprime son profil et ses notifications (les tickets restent, rattachés au projet).

## À faire / limites connues

- Fixer officiellement les durées de conservation (tickets, journaux d'e-mails) avec le DPO de Kwark.
- La purge automatique de la corbeille à 30 jours est prévue dans la V2 (lot « Corbeille »).
- Pièces jointes (V2) : types autorisés uniquement, bucket privé, accès par URL signée à durée limitée.
