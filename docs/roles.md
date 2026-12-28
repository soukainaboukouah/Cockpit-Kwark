# Rôles : ce que chacun voit et peut faire

Les droits sont **appliqués par la base (RLS)**, pas seulement masqués dans l'interface. Chaque ligne ci-dessous est vérifiée par un test SQL
(`npm run db:test`) qui joue le rôle concerné ; le fichier de test est indiqué.

| Fonction | Super admin | Membre | Collaborateur | Visiteur (sans compte) | Test |
| --- | :-: | :-: | :-: | :-: | --- |
| Se connecter / s'inscrire (`@kwark.education`) | ✅ | ✅ | ✅ | inscription seulement | m1, m10 |
| Page Helpdesk (envoyer une demande) | ✅ | ✅ | ✅ | ✅ (anti-robot, 5/heure/e-mail) | m3 |
| Voir les projets | tous | les siens | ❌ | ❌ | m1, m2 |
| Créer / archiver un projet | ✅ | ❌ | ❌ | ❌ | m2 |
| Voir les tickets | tous | ceux de ses projets | seulement ses demandes | ❌ | m2 |
| Créer / modifier un ticket | ✅ | sur ses projets actifs | ❌ (lecture seule) | ❌ | m2 |
| Sprints : créer, démarrer, modifier, terminer, lire le rapport | ✅ | sur ses projets | ❌ | ❌ | m20 |
| Changer l'ordre du backlog (`reorder_tickets`) | ✅ | sur ses projets | ❌ | ❌ | m16 |
| Voir le temps passé par ticket d'un projet (totaux seulement, `project_time_spent`) | ✅ | ses projets | ❌ | ❌ | m16 |
| Bouton « Signaler » (`report_platform_issue`, 10 par heure) | ✅ | ✅ | ✅ | ❌ | m16 |
| Lire les retours (projet interne « KBoard · Retours plateforme ») | ✅ | ❌ | sa propre demande seulement | ❌ | m16 |
| Changer statut / priorité / assigné (sur place ou en groupe) | ✅ | sur ses projets | ❌ | ❌ | m2, `test:ux:lots` |
| Type, story points, Epic, sous-tickets, tickets liés | ✅ | sur ses projets (lien : il doit voir les deux tickets) | type en lecture seule | ❌ | m19 |
| Supprimer un ticket (corbeille, restaurable 30 jours) | ✅ | sur ses projets | ❌ | ❌ | m12 |
| Voir la corbeille, restaurer | ✅ | celle de ses projets | ❌ | ❌ | m12 |
| Supprimer définitivement, lancer la purge | ✅ | ❌ | ❌ | ❌ | m12 |
| Type, échéance, temps prévu : modifier ; voir l'historique et saisir du temps depuis la fiche | ✅ | sur ses projets | ❌ (type et échéance en lecture seule, pas d'historique ni de temps) | ❌ | m13 |
| Commenter, répondre au demandeur par e-mail | ✅ | sur ses projets | commentaires publics de ses demandes | ❌ | m2, m7 |
| Notes internes | lues et écrites | lues et écrites | **jamais lues** | ❌ | m7 |
| Valider / ignorer la suggestion de l'IA | ✅ | sur ses projets | ❌ | ❌ | m4 |
| Lire le Journal de l'IA, les e-mails envoyés, les automatisations | ✅ | ❌ | ❌ | ❌ | m4, m7, m11 |
| Saisir ses heures | ✅ | sur ses projets + « Hors projet » | tout projet actif + « Hors projet » | ❌ | m5 |
| Soumettre sa semaine (elle est alors verrouillée) | ✅ | ✅ | ✅ | ❌ | m22 |
| Valider, renvoyer, rouvrir une semaine | ✅ (pas la sienne, sauf seule super admin) | ❌ | ❌ | ❌ | m22 |
| Joindre un fichier ou un lien à un ticket | ✅ | sur ses projets actifs | sur ses demandes (sans voir ceux des notes internes) | ❌ | m21 |
| Mentionner quelqu'un dans une note interne | ✅ | sur ses projets | ❌ | ❌ | m21 |
| Choisir son thème (clair, sombre, système) | le sien | le sien | le sien | ❌ | m23 |
| Lire les heures des autres | ✅ (lecture seule) | ❌ | ❌ | ❌ | m5 |
| Modifier les heures d'un autre | ❌ (même super admin) | ❌ | ❌ | ❌ | m5 |
| Tableau de bord | tout | ses projets et ses heures | ❌ (redirigé) | ❌ | m6 |
| Mon travail | ✅ | ✅ | ❌ (arrive sur Helpdesk) | ❌ | `test:ux` |
| Voir les profils | tous | personnes de ses projets | le sien seulement | ❌ | m1 |
| « Mon profil » : modifier SON prénom, nom, poste, objectif d'heures, préférences d'e-mail, page d'arrivée | ✅ (le sien) | ✅ (le sien) | ✅ (le sien) | ❌ | m15 |
| Modifier le poste, l'objectif ou les préférences d'une autre personne | ❌ (même super admin) | ❌ | ❌ | ❌ | m15 |
| Changer un rôle, inviter, créer un compte | ✅ | ❌ | ❌ | ❌ | m1 |
| Administration (utilisateurs, IA, automatisations) | ✅ | ❌ | ❌ | ❌ | m1, m11 |
| Lancer « Relance des feuilles de temps » | ✅ | ❌ (403) | ❌ | ❌ (401) | m11 |

## Menu latéral par rôle

- **Collaborateur** : Helpdesk, Mes demandes, Ma feuille de temps. (Depuis UX-3, « Helpdesk » n'est plus dans le menu des membres ni des super admins : ils ont les Tickets ; la page publique `/helpdesk` reste ouverte à tous par son adresse.)
- **Membre** : Mon travail, Tickets, Projets, Ma feuille de temps, Tableau de bord. Le type d'activité, le client, le lieu et « facturable » d'une ligne d'heures suivent la règle de la ligne : chacun ne lit et ne modifie que les siennes (une super admin les lit toutes, sans pouvoir les modifier). Les trois vues Jour / Semaine / Mois lisent et écrivent avec les droits de la personne connectée : aucune règle d'accès n'a changé, l'export CSV de « Ma feuille de temps » ne contient que ses propres heures.
- **Super admin** : tout le menu du membre + Feuilles de l'équipe, Mes demandes et Administration (onglets Utilisateurs, Journal de l'IA, Automatisations).

Navigation (UX-1, sans changement de droits) : la fiche d'un ticket ouverte depuis un projet s'affiche sous `/projets/{projet}/tickets/{n}` (même composant, mêmes règles d'accès que `/tickets/{n}`) ; un projet s'ouvre sur le sprint en cours (sinon sur le backlog), la dernière vue choisie est mémorisée par personne (dans le navigateur) ; l'assignation en un clic utilise les droits existants (membre = tickets de SES projets, super admin = tous).

La page `/helpdesk` reste publique : tout le monde peut l'ouvrir par son adresse, même sans que le menu la propose.

Un accès direct par l'adresse à une page non autorisée redirige vers la page d'accueil du rôle (`homePathFor`, `ProtectedRoute`).

## Comment obtenir un rôle

Un compte créé par inscription ou par invitation démarre en `collaborateur`. **Seule une super admin** change un rôle
(`protect_profile_fields`) ; la dernière super admin ne peut pas être rétrogradée.
