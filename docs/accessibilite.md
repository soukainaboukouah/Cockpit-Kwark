# Accessibilité — contrastes WCAG 2.1 niveau AA

Document de preuve pour l'audit. Il consigne les décisions de contraste prises pour le design system de Cockpit Kwark (étape M1b) et les ratios mesurés.

- **Méthode** : rapport de contraste calculé avec la formule officielle WCAG 2.1 (luminance relative sRGB), arrondi au centième.
- **Critères visés** :
  - **1.4.3 Contraste (minimum)** : texte normal ≥ 4,5:1.
  - **1.4.11 Contraste du contenu non textuel** : contours de composants d'interface et indicateurs de focus ≥ 3:1.
  - **2.4.7 Focus visible** : le focus clavier est toujours visible.
- **Source des valeurs** : les tokens de `src/index.css` (bloc `@theme`). La page `/design-system` les montre en situation.

## 1. Décisions

### Décision 1 — Boutons principaux : fond #3D57D9, texte blanc

| | |
|---|---|
| **Choix** | Fond `#3D57D9` (token `action`), texte blanc. Survol et clic : fond `#2E46B8` (token `action-hover`). |
| **Pourquoi** | Le texte blanc sur le periwinkle de la charte `#6580F7` ne donne que 3,51:1, sous le seuil de 4,5:1. |
| **Règle associée** | `#6580F7` (et `#5570F0`) restent réservés aux accents **décoratifs** : icônes, pastilles, dégradé du logo, fonds doux. Jamais comme fond d'un texte blanc. |
| **Composant** | `src/components/ui/Button.tsx` |

| Élément | Premier plan | Arrière-plan | Ratio | Minimum | Critère | Résultat |
|---|---|---|---|---|---|---|
| Bouton principal : texte | `#FFFFFF` | `#3D57D9` | **5,89:1** | 4,5:1 | 1.4.3 | ✅ Conforme |
| Bouton principal : texte (survol / clic) | `#FFFFFF` | `#2E46B8` | **7,82:1** | 4,5:1 | 1.4.3 | ✅ Conforme |

### Décision 2 — Contour des champs : #8794AE

| | |
|---|---|
| **Choix** | Contour des champs de saisie (Input, Textarea, SelectField, liste de projets) : `#8794AE` (token `field`). |
| **Pourquoi** | Le contour `#C9D3E4` de la charte ne donne que 1,51:1 sur fond blanc, sous le seuil de 3:1 du critère 1.4.11. |
| **Règle associée** | `#C9D3E4` (token `divider`) est conservé pour les séparateurs, les bordures de cartes et le cadre en pointillés des états vides : ce ne sont pas des contours de champs. Les bordures de cartes courantes utilisent `#E1E7F1` (token `line`). |
| **Composant** | `src/components/ui/Field.tsx` |

| Élément | Premier plan | Arrière-plan | Ratio | Minimum | Critère | Résultat |
|---|---|---|---|---|---|---|
| Champs : contour sur fond blanc | `#8794AE` | `#FFFFFF` | **3,05:1** | 3:1 | 1.4.11 | ✅ Conforme |

Au survol d'un champ, le contour passe à `#4A5468` (ratio ci-dessous), pour ne jamais descendre sous 3:1.

### Synthèse des trois ratios retenus

| Élément | Premier plan | Arrière-plan | Ratio | Minimum | Critère | Résultat |
|---|---|---|---|---|---|---|
| Bouton principal : texte | `#FFFFFF` | `#3D57D9` | **5,89:1** | 4,5:1 | 1.4.3 | ✅ Conforme |
| Bouton principal : texte (survol / clic) | `#FFFFFF` | `#2E46B8` | **7,82:1** | 4,5:1 | 1.4.3 | ✅ Conforme |
| Champs : contour sur fond blanc | `#8794AE` | `#FFFFFF` | **3,05:1** | 3:1 | 1.4.11 | ✅ Conforme |

### Combinaisons écartées (pour mémoire)

| Élément | Premier plan | Arrière-plan | Ratio | Minimum | Critère | Résultat |
|---|---|---|---|---|---|---|
| Texte blanc sur periwinkle (écarté) | `#FFFFFF` | `#6580F7` | **3,51:1** | 4,5:1 | 1.4.3 | ❌ Non conforme |
| Contour de champ #C9D3E4 (écarté) | `#C9D3E4` | `#FFFFFF` | **1,51:1** | 3:1 | 1.4.11 | ❌ Non conforme |

## 2. Autres combinaisons vérifiées

| Élément | Premier plan | Arrière-plan | Ratio | Minimum | Critère | Résultat |
|---|---|---|---|---|---|---|
| Bouton de suppression (danger) : texte | `#FFFFFF` | `#B4232A` | **6,53:1** | 4,5:1 | 1.4.3 | ✅ Conforme |
| Bouton de suppression : texte (survol / clic) | `#FFFFFF` | `#8F1B21` | **8,95:1** | 4,5:1 | 1.4.3 | ✅ Conforme |
| Corps de texte sur fond de page | `#101A33` | `#F7F9FC` | **16,35:1** | 4,5:1 | 1.4.3 | ✅ Conforme |
| Texte secondaire sur blanc | `#4A5468` | `#FFFFFF` | **7,61:1** | 4,5:1 | 1.4.3 | ✅ Conforme |
| Texte secondaire sur fond de page | `#4A5468` | `#F7F9FC` | **7,22:1** | 4,5:1 | 1.4.3 | ✅ Conforme |
| Texte indicatif (placeholder) sur blanc | `#5B6579` | `#FFFFFF` | **5,86:1** | 4,5:1 | 1.4.3 | ✅ Conforme |
| Liens et titres de marque sur blanc | `#3D57D9` | `#FFFFFF` | **5,89:1** | 4,5:1 | 1.4.3 | ✅ Conforme |
| Liens sur fond de page | `#3D57D9` | `#F7F9FC` | **5,59:1** | 4,5:1 | 1.4.3 | ✅ Conforme |
| Texte secondaire sur navy (sidebar) | `#AEB8D4` | `#000E2B` | **9,66:1** | 4,5:1 | 1.4.3 | ✅ Conforme |
| Texte secondaire sur élément actif de la sidebar | `#AEB8D4` | `#16264F` | **7,45:1** | 4,5:1 | 1.4.3 | ✅ Conforme |
| Texte blanc sur élément actif de la sidebar | `#FFFFFF` | `#16264F` | **14,74:1** | 4,5:1 | 1.4.3 | ✅ Conforme |
| Badge « En cours » | `#3D57D9` | `#E4E8FD` | **4,84:1** | 4,5:1 | 1.4.3 | ✅ Conforme |
| Badge « À faire » / « Basse » | `#4A5468` | `#EEF1F6` | **6,72:1** | 4,5:1 | 1.4.3 | ✅ Conforme |
| Badge « Bloqué » / « Urgente » | `#B4232A` | `#FDECEC` | **5,72:1** | 4,5:1 | 1.4.3 | ✅ Conforme |
| Badge « Fait » / alerte succès | `#0B6B47` | `#E3F6EE` | **5,82:1** | 4,5:1 | 1.4.3 | ✅ Conforme |
| Badge « Haute » / alerte attention | `#8A5A12` | `#FDF1DC` | **5,29:1** | 4,5:1 | 1.4.3 | ✅ Conforme |
| Lettre « k » du logo sur menthe | `#000E2B` | `#6EE5C2` | **12,43:1** | 4,5:1 | 1.4.3 | ✅ Conforme |
| Lettre « k » du logo sur periwinkle (bas du dégradé) | `#000E2B` | `#6580F7` | **5,45:1** | 4,5:1 | 1.4.3 | ✅ Conforme |
| Anneau de focus clavier sur blanc | `#3D57D9` | `#FFFFFF` | **5,89:1** | 3:1 | 2.4.7 / 1.4.11 | ✅ Conforme |
| Anneau de focus clavier sur fond de page | `#3D57D9` | `#F7F9FC` | **5,59:1** | 3:1 | 2.4.7 / 1.4.11 | ✅ Conforme |
| Anneau de focus clavier sur navy (menthe) | `#6EE5C2` | `#000E2B` | **12,43:1** | 3:1 | 2.4.7 / 1.4.11 | ✅ Conforme |
| Contour de champ au survol | `#4A5468` | `#FFFFFF` | **7,61:1** | 3:1 | 1.4.11 | ✅ Conforme |

## 3. Points hors périmètre du critère

- **États désactivés** (boutons, champs) : exemptés de contraste par WCAG 1.4.3 et 1.4.11.
- **Bordure du bouton secondaire** (`#C9D3E4`) : le bouton est identifié par son libellé (texte ≥ 4,5:1), donc le contour n'est pas indispensable à sa perception.
- **Couleurs d'état vives** (succès `#1FB57E`, alerte `#E8A13B`, erreur `#E5484D`) : utilisées seulement pour des pastilles, icônes et bordures, toujours accompagnées d'un libellé. Le **texte** utilise les versions foncées `#0B6B47`, `#8A5A12`, `#B4232A`.

## 4. Reproduire un calcul

Luminance relative d'une couleur sRGB : `L = 0,2126·R + 0,7152·G + 0,0722·B`, où chaque composante `c` (0 à 1) est convertie par `c ≤ 0,03928 ? c/12,92 : ((c+0,055)/1,055)^2,4`. Rapport de contraste : `(L_claire + 0,05) / (L_sombre + 0,05)`.
