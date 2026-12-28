# Design system de KBoard

Ce document explique **comment** le design system a été construit et **pourquoi**. La vitrine vivante est la page `/design-system` (réservée aux super admins) ; les valeurs sont dans `src/index.css` (bloc `@theme`) ; les contrastes mesurés sont dans `docs/accessibilite.md`.

## 1. Principes

1. **Une seule source de vérité : les tokens.** Couleurs, rayons, ombres, largeurs sont déclarés une fois dans `@theme` (Tailwind v4, pas de fichier de configuration). Un composant n'écrit jamais de valeur de couleur en dur : il utilise la classe du token (`bg-action`, `text-danger-ink`, `shadow-popover`…).
2. **Toujours utiliser les composants de `src/components/ui/`** plutôt que d'écrire des classes à la main.
3. **Le contraste prime sur la charte.** Quand une couleur de la charte ne passe pas WCAG AA, on la remplace et on le documente (voir « Écarts avec la charte »).
4. **Le clavier est un usage normal**, pas une option : tout composant se pilote sans souris, avec un focus toujours visible.
5. **Trois états à chaque écran qui charge des données** : chargement (squelette), erreur (message clair + « Réessayer »), vide (aide + action).

## 2. Tokens

| Famille | Tokens | Remarque |
| --- | --- | --- |
| Marque | `navy`, `navy-active`, `periwinkle*`, `lavender`, `sky`, `mint` | le periwinkle `#6580F7` est décoratif seulement (jamais fond d'un texte blanc : 3,5:1) |
| Action | `action` `#3D57D9`, `action-hover` `#2E46B8` | boutons principaux, texte blanc 5,89:1 |
| Surfaces | `surface` (cartes, champs, menus : jamais `bg-white`), `floating` (bouton « Signaler », messages, info-bulles), `page`, `line`, `divider`, `field` | `field` `#8794AE` = contour des champs (3,05:1) |
| Texte | `heading` (titres : jamais `text-navy`), `ink`, `muted`, `placeholder`, `on-navy` | |
| États | `success*`, `warning*`, `danger*`, `danger-hover`, `neutral-soft`, `status-todo` | la couleur vive pour les pastilles, la version `*-ink` pour le texte |
| Rayons | `radius-field` 10 px, `radius-button` 10 px (comme les champs, depuis UX-2), `radius-card` 20 px, `radius-badge` 999 px | |
| Ombres | `shadow-card`, `shadow-primary`, `shadow-popover`, `shadow-dialog` | ombres bleutées |
| Dimensions | `container-drawer` 560 px, `container-page` 1 280 px | largeur du panneau latéral ; largeur unique du contenu de toutes les pages (`max-w-page`, centrée, marges de 40 px) |
| Animation | `animate-toast-in` | désactivée si la personne demande « réduire les animations » |

## 2 bis. Composants d'assignation et de navigation (UX-1)

- **`AssigneeControl`** : la seule commande d'assignation de l'application (liste, backlog, Kanban, fiche, Mon travail). Personne d'assigné = bouton « M'assigner » ; moi = mon avatar avec une croix « Me retirer » (visible au survol et au clavier, toujours visible sur écran tactile) ; une autre personne = avatar et nom court « Prénom N. » ; la flèche (`Menu`) ne sert qu'à choisir quelqu'un d'autre. Montré dans `/design-system`.
- **Cartes et lignes cliquables** (`rowLinkProps`, `src/lib/ticketContext.ts`) : un clic n'importe où ouvre le ticket, Ctrl/Cmd + clic ou clic molette l'ouvre dans un nouvel onglet ; les boutons, liens et menus à l'intérieur gardent leur action.
- **Fil d'Ariane** (`<nav aria-label="Fil d'Ariane">`, dernier maillon `aria-current="page"`) et **précédent / suivant** sur la fiche ticket ; la surbrillance du menu latéral suit l'origine (`Sidebar` : `active` imposé, `aria-current` cohérent avec ce qu'on voit).

## 2 ter. Avatars colorés et « Mon profil » (M17)

- **`Avatar`** (`src/components/ui/Avatar.tsx`) : pastille ronde à initiales. Sa couleur vient d'un petit calcul sur le nom (`avatarTone`) parmi **7 teintes douces** déjà définies en tokens (`--color-act-*-soft` pour le fond, `-ink` pour le texte, ratio ≥ 4,5:1) : une même personne garde la même couleur dans le menu, les tickets, le Kanban et les commentaires. Aucune valeur de couleur écrite dans le composant. Les photos de profil restent pour la V2.
- **Carte utilisateur du menu** (`Sidebar`, prop `profileTo`) : c'est un lien vers `/mon-profil` (texte caché « ouvrir mon profil » pour les lecteurs d'écran, afin que le nom accessible contienne le texte visible) ; le bouton « Se déconnecter » reste à côté.
- **Page `ProfilePage`** : trois cartes (Identité, Préférences, Sécurité) construites uniquement avec les composants existants (`Card`, `Input`, `SelectField`, `Checkbox`, `ConfirmModal`, `Alert`, `useToast`). Les erreurs sont écrites sous le champ concerné, les enregistrements confirmés par un toast.

## 2 quater. Types de ticket et story points (V2, lot 1)

- `IssueTypeBadge` : le type est toujours écrit en toutes lettres, jamais signalé par la seule couleur. Epic et Sous-tâche ont leurs tokens (`epic-*`, `subtask-*` dans `src/index.css`).
- `PointsBadge` : pastille chiffrée, « ? » = à estimer.
- `ChipGroup` : choix unique en étiquettes visibles (boutons `aria-pressed`). Parcourir au clavier ne change rien, Entrée ou Espace valide.
- `AssigneeControl compact` : « M'assigner » sans icône, pour les cartes et les colonnes étroites.

## 2 quinquies. Sprints (V2, lot 2)

- **Bloc de sprint** (`BacklogTable`) : une carte par sprint, en-tête avec dates, nombre de tickets et trois pastilles de points (à faire, en cours ou bloqués, faits), chacune nommée pour les lecteurs d'écran et au survol.
- **`SprintSummary`** : quatre chiffres ; la barre des points est décorative, ses valeurs sont écrites dessous. « Bloqué » passe en ambre seulement s'il y en a.
- **`ActiveSprintBadge`** : « En cours » d'un sprint en vert (prototype), différent du statut « En cours » d'un ticket, en bleu.
- **Carte du tableau** : titre, type, numéro, points, personne. Bloqué = contour ambre et texte. Les sous-tâches se déplient dans la carte par un vrai bouton (`aria-expanded`).

## 2 sexies. Pièces jointes, feuilles de temps, thème sombre (V2, lots 3 à 5)

- **`AttachmentsSection`**, **`MentionTextarea`** : liste de fichiers avec type écrit ; liste des personnes au clavier (flèches, Entrée, Échap).
- **`WeekStatusBar`** : trois étapes écrites et numérotées, l'étape en cours porte `aria-current="step"`. Un jour incomplet est orange **et** écrit « incomplet ».
- **`Sidebar compact`** : menu réduit aux icônes, chaque entrée garde son nom pour les lecteurs d'écran.
- **Thème sombre** : mêmes tokens, autres valeurs (`:root[data-theme='sombre']`). Un composant ne connaît jamais le thème.

## 3. Composants de base (socle)

| Composant | Rôle | Choix de conception |
| --- | --- | --- |
| `Menu` | menu « ⋯ », choix de statut ou d'assigné | s'affiche dans la page (`position: fixed`, portail) pour ne jamais être coupé par un tableau qui défile ; se place au-dessus s'il manque de la place ; **l'action dangereuse est toujours en dernier, après un séparateur** : le composant le garantit lui-même, quel que soit l'ordre fourni |
| `Popover` | saisie rapide sous un bouton ou une case (temps, commentaire) | non modal ; Échap ou clic en dehors ferme ; Tab au-delà du dernier champ ferme aussi (jamais de panneau orphelin) |
| `Toast` | confirmation avec « Annuler », erreur lisible | deux zones annoncées aux lecteurs d'écran (erreur immédiate) ; minuteur arrêté au survol et au focus ; 4 toasts maximum ; passe en haut ou au-dessus du pied de page quand une fenêtre est ouverte pour ne pas cacher ses boutons |
| `Drawer` | panneau latéral de 560 px (« Ajouter une ligne », « Signaler ») | en-tête et pied fixes, contenu qui défile ; même comportement clavier que `Modal` |
| `Skeleton`, `SkeletonRows` | état de chargement | décoratifs (`aria-hidden`) + texte caché annoncé aux lecteurs d'écran |
| `ErrorState` | état d'erreur | jamais de texte technique ; bouton « Réessayer » |
| `useDialogBehavior` | comportement commun de `Modal` et `Drawer` | focus piégé, Échap, retour du focus, page figée. Il ne dépend que de `open` : c'est la correction du bug « le champ perd le focus à chaque caractère » |

Composants UX-2 (charte) :

| Composant | Rôle |
| --- | --- |
| `Select` | **remplace tous les `<select>` natifs** : bouton + menu (`Menu`), pastille de couleur pour les statuts et priorités, flèches / Début / Fin / Échap au clavier, le focus revient sur le bouton, même quand il a été désactivé pendant l'enregistrement (`useRestoreFocus`) |
| `DatePicker` | **remplace le champ date natif** : bouton « 16 déc. 2026 » + calendrier (flèches, Début/Fin, PageHaut/PageBas, « Aujourd'hui », « Effacer »), jour courant marqué `aria-current="date"` |
| `DateText` | affiche une date au format unique « 16 déc. » (année seulement si ce n'est pas l'année en cours) ; la date complète et l'heure sont au survol (`title`) ; `<time dateTime>` |
| `Button` | **trois hauteurs seulement** : 44 px (principal / danger), 36 px (secondaire, filtres), 32 px (actions de ligne, onglets) ; `buttonClass(variant, size?)` |

Composants UX-3 (backlog et retours) :

| Composant | Rôle |
| --- | --- |
| `FilterPill` / `ProjectToolbar` | filtres en pastilles (assigné, priorité, type, origine) + recherche + filtre rapide par avatar ; la pastille se colore quand un filtre est actif ; communs au Kanban et au backlog |
| `BacklogTable` | tableau groupé par statut (ARIA `table` / `row` / `cell`), modification sur place, ordre au glisser-déposer (souris, clavier : Espace, flèches, Espace) ou « Monter / Descendre » dans le menu « ⋯ » ; sous 1 040 px de large il s'empile (requête de conteneur, pas de défilement horizontal) |
| `ReportButton` | bouton flottant « Signaler » (navy, 44 px) + panneau `Drawer` ; le focus revient sur le bouton à la fermeture |

Règle : aucune date n'est écrite à la main, toujours `formatDay` / `formatDayTime` / `formatFull` de `src/lib/format.ts` ou `DateText`.

Composants déjà présents : `Button` (principal, secondaire, fantôme, danger), `Input`, `Textarea`, `Select` (ancien `SelectField`), `Checkbox`, `Card`, `Badge` (statuts, priorités), `Modal`, `ConfirmModal`, `Tabs`, `Avatar`, `Sidebar`, `PageHeader`, `EmptyState`, `Loader`, `Alert`, `NotificationBellView`.

## 4. Différences avec des composants par défaut

- **Pas de bibliothèque de composants externe** : les composants sont écrits pour Kwark (aucune dépendance de plus, aucun style à contourner). Seul `@dnd-kit/core` est utilisé, pour le glisser-déposer.
- **Le menu et le popover sont rendus hors du tableau** : un menu natif dans une cellule de tableau défilant est coupé.
- **La charte est ajustée pour l'accessibilité** : bouton principal en `#3D57D9` + texte blanc (et non le periwinkle), champs en `#8794AE`, bouton de suppression en `#B4232A`.
- **Les libellés sont toujours visibles ou lus** : un champ a un libellé (visible ou `sr-only`), un bouton qui n'a qu'une icône a un `aria-label`.

## 5. Écarts avec la charte reçue (lot de refonte)

| Charte | Problème | Retenu |
| --- | --- | --- |
| bouton rouge `#E5484D` + texte blanc | 3,91:1 (< 4,5:1) | `#B4232A` (6,53:1), survol `#8F1B21` |
| contour de champ `#D5DAE6` | 1,40:1 (< 3:1) | `#8794AE` (3,05:1) |
| segments de graphiques `#A9B4D0`, `#E5A13B`, `#8FA2E8` | 2,07 à 2,47:1 (< 3:1) | à traiter au lot 5 |
| primaire `#3D5AD8`, sidebar `#0A1230`, cartes 14 px | approximations tirées des maquettes | on garde les tokens existants (`#3D57D9`, `#000E2B`, 20 px) |

## 6. Vérifier

- `npm run test:socle` : 81 contrôles dans un vrai navigateur (clavier, focus, lecteurs d'écran via axe-core, trois tailles d'écran, position des menus et des toasts). Captures dans `docs/captures/socle/`.
- `npm run test:ux` : parcours complets de l'application, avec axe-core sur chaque écran.
- Page `/design-system` : tous les composants dans leurs états.

*Ce document est complété à chaque lot : les composants des lots suivants (tableau, fiche ticket, grille de temps) y sont ajoutés avec leurs choix de conception.*
- **`KanbanBoard` en gros volume** : options `compact` (carte compacte), `sort`, `columnLimit` + `moreHref` (« + N autres »), `doneFold` (colonne « Fait » repliable) et `fixedHeight` (colonnes à la hauteur de la fenêtre, défilement interne, en-tête collé avec son compteur). `usePersisted` mémorise un choix par personne dans `localStorage`.
