# Automatisations

Chaque flux suit le même schéma : **déclencheur → traitement → résultat**, avec une trace consultable. Aucun envoi d'e-mail ne bloque jamais l'action
de l'utilisateur : un échec est écrit dans `email_logs`.

## 1. Demande helpdesk : accusé de réception + tri par l'IA + notifications

```mermaid
flowchart TD
  A[Visiteur ou collaborateur envoie le formulaire /helpdesk] --> B[Edge Function submit-helpdesk<br/>validation, champ piège, 5 demandes/heure/e-mail]
  B --> C[(Ticket créé : source helpdesk, à faire, priorité normale)]
  C --> D[Trigger notify_new_helpdesk_ticket]
  D --> E[Notification dans la cloche<br/>membres du projet + super admins]
  B -. arrière-plan .-> F[Edge Function send-email : accusé de réception]
  F --> G[(email_logs : envoyé ou échec)]
  B -. arrière-plan .-> H[Edge Function triage-ticket : API Claude]
  H --> I[(Suggestion IA : catégorie, priorité, brouillon)]
  H --> J[(agent_logs : durée, jetons, coût)]
  I --> K[Une personne de l'équipe valide, modifie ou ignore]
```

- **Résultat visible** : ticket en temps réel dans Kanban / Tickets, badge « Suggestion IA », e-mail d'accusé au demandeur.
- **Échecs** : analyse IA en échec → `ai_status = echec` + bouton « Relancer l'analyse » ; e-mail en échec → ligne `echec` dans `email_logs`.
  Valider une suggestion IA **n'envoie jamais** d'e-mail.

## 2. Réponse au demandeur et assignation (e-mails)

```mermaid
flowchart LR
  A[Fiche ticket : « Réponse au demandeur (e-mail) »] --> B[send-email]
  B --> C[Destinataire relu en base]
  C --> D[Resend]
  B --> E[(Commentaire enregistré + badge « Envoyé par e-mail »)]
  F[Changement d'assigné] --> G[send-email : assignation]
  F --> H[Trigger notify_ticket_assigned : notification]
```

## 3. Relance des feuilles de temps (tâche planifiée)

```mermaid
flowchart TD
  A[pg_cron : vendredi 14 h et 15 h UTC] --> B{16 h à Paris ?}
  B -- non --> Z[Rien]
  B -- oui --> C[pg_net : POST vers l'Edge Function timesheet-reminders<br/>en-tête x-cron-secret]
  M[Super admin : bouton « Lancer maintenant »] --> D
  C --> D[Fonction : vérifie le secret ou la super admin]
  D --> E[unsubmitted_timesheet_people : semaine non soumise]
  E --> F[Notification dans la cloche]
  E --> G[E-mail via l'adaptateur]
  G --> H[(email_logs)]
  F --> I[(automation_runs : date, déclenchement, résultat, nb d'e-mails)]
```

- **Visible** : Administration → Automatisations (journal + « Lancer maintenant »).
- **Sécurité** : le secret du cron est généré en base à l'application de la migration (table `internal_secrets`, illisible par l'application) ; il n'est dans aucun fichier.
  Le cron appelle la fonction avec ce secret, une super admin avec sa session ; tout autre appel reçoit 401 / 403.
- **Heure** : `pg_cron` raisonne en UTC ; la fonction ne continue que s'il est 16 h à Paris (donc correct été comme hiver).

## 4. Purge de la corbeille (tâche planifiée)

```mermaid
flowchart LR
  A[pg_cron : chaque nuit, 3 h 30 UTC] --> B[purge_expired_trash]
  M[Super admin : « Lancer maintenant »] --> B
  B --> C[Supprime les tickets en corbeille depuis plus de 30 jours<br/>avec commentaires et notifications]
  C --> D[(automation_runs : date, déclenchement, nombre de tickets)]
```

- **Visible** : Administration → Automatisations (carte « Purge de la corbeille » + journal, colonne e-mails = « — »).
- **Sécurité** : fonction SQL seule (aucun appel réseau, aucun secret) ; un appel depuis l'application exige une super admin et le déclenchement `manuel`.

## Adaptateur d'e-mail

`supabase/functions/_shared/email.ts` définit l'interface `EmailProvider` ; aujourd'hui **Resend**. Passer au service d'e-mail de Kwark = ajouter une
classe et régler le secret `EMAIL_PROVIDER`, sans toucher au reste.

## Limites connues (à dire au jury)

- **Resend sans domaine vérifié** : l'expéditeur est `onboarding@resend.dev` et Resend ne livre **que** à l'adresse du propriétaire du compte Resend.
  Les autres destinataires reçoivent une erreur 403 (journalisée, rien n'est bloqué). Pour la démo, utiliser cette adresse comme demandeur.
  Le correctif est de vérifier le domaine `kwark.education` chez Resend (ou de passer au service d'e-mail de Kwark).
- **E-mails d'authentification (confirmation d'inscription, mot de passe oublié, invitation)** : envoyés par le service intégré de Supabase,
  limité (2 e-mails par heure, réservé aux membres de l'équipe du projet Supabase tant qu'aucun SMTP personnalisé n'est configuré).
  En production réelle : brancher un SMTP (Resend ou celui de Kwark) dans Supabase → Authentication → SMTP.
- **Relance** : toute personne qui n'a pas soumis sa semaine, même à 35 h ; les congés ne sont pas connus de KBoard (saisir une absence, puis soumettre).
- **Pas de nouvelle tentative automatique** d'un e-mail en échec : il est journalisé, la relance se refait à la main.

## Nettoyage des pièces jointes (V2, lot 3)

Chaque nuit à 3 h 45 UTC, `pg_cron` appelle l'Edge Function `cleanup-attachments` : elle efface du stockage les fichiers dont la ligne n'existe plus (ticket ou note supprimés définitivement) et écrit une ligne dans `automation_runs`. Une super admin peut la lancer depuis Administration → Automatisations.
