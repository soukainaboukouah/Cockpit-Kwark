import type { LandingPage, Role } from '../types'

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: 'Super admin',
  membre: 'Membre',
  collaborateur: 'Collaborateur',
}

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  super_admin: 'Accès complet, y compris l’administration des utilisateurs.',
  membre: 'Projets, tickets, feuille de temps et tableau de bord.',
  collaborateur: 'Helpdesk, ses demandes et sa feuille de temps.',
}

export interface NavItem {
  path: string
  label: string
  roles: Role[]
}

/** Menu latéral : chaque entrée liste les rôles qui y ont accès (l'ordre ci-dessous est celui du menu). */
export const NAV_ITEMS: NavItem[] = [
  { path: '/mon-travail', label: 'Mon travail', roles: ['membre', 'super_admin'] },
  { path: '/tickets', label: 'Tickets', roles: ['membre', 'super_admin'] },
  { path: '/projets', label: 'Projets', roles: ['membre', 'super_admin'] },
  { path: '/feuille-de-temps', label: 'Ma feuille de temps', roles: ['collaborateur', 'membre', 'super_admin'] },
  { path: '/feuilles-equipe', label: 'Feuilles de l’équipe', roles: ['super_admin'] },
  { path: '/helpdesk', label: 'Helpdesk', roles: ['collaborateur', 'super_admin'] },
  { path: '/mes-demandes', label: 'Mes demandes', roles: ['collaborateur', 'super_admin'] },
  { path: '/tableau-de-bord', label: 'Tableau de bord', roles: ['membre', 'super_admin'] },
  // Le Journal de l'IA est un onglet de l'Administration (/administration/journal-ia).
  { path: '/administration', label: 'Administration', roles: ['super_admin'] },
]

/** Le collaborateur garde son menu d'origine : Helpdesk, Mes demandes, Ma feuille de temps. */
const COLLABORATEUR_ORDER = ['/helpdesk', '/mes-demandes', '/feuille-de-temps']

export function navItemsFor(role: Role): NavItem[] {
  const items = NAV_ITEMS.filter((item) => item.roles.includes(role))
  if (role !== 'collaborateur') return items
  return COLLABORATEUR_ORDER.map((path) => items.find((i) => i.path === path)).filter((i): i is NavItem => !!i)
}

/** Pages que chacun peut choisir comme page d'arrivée (dans la limite de ce que son rôle permet). */
const LANDING_TARGETS: Record<Exclude<LandingPage, 'auto'>, { label: string; path: string }> = {
  tickets: { label: 'Tickets', path: '/tickets' },
  projets: { label: 'Projets', path: '/projets' },
  feuille_de_temps: { label: 'Ma feuille de temps', path: '/feuille-de-temps' },
  tableau_de_bord: { label: 'Tableau de bord', path: '/tableau-de-bord' },
  mes_demandes: { label: 'Mes demandes', path: '/mes-demandes' },
}

/** Page d'arrivée par défaut : « Mon travail » pour l'équipe, le Helpdesk pour un collaborateur. */
export function defaultHomePath(role: Role): string {
  return role === 'collaborateur' ? '/helpdesk' : '/mon-travail'
}

/** Page d'arrivée : le choix de la personne s'il est permis par son rôle, sinon la page par défaut. */
export function homePathFor(role: Role, landing?: LandingPage | null): string {
  if (landing && landing !== 'auto') {
    const target = LANDING_TARGETS[landing]
    if (target && navItemsFor(role).some((i) => i.path === target.path)) return target.path
  }
  return defaultHomePath(role)
}

/** Choix proposés dans « Mon profil » pour la page d'arrivée. */
export function landingChoicesFor(role: Role): { value: LandingPage; label: string }[] {
  const allowed = new Set(navItemsFor(role).map((i) => i.path))
  const choices: { value: LandingPage; label: string }[] = [
    { value: 'auto', label: role === 'collaborateur' ? 'Par défaut (Helpdesk)' : 'Par défaut (Mon travail)' },
  ]
  for (const [value, target] of Object.entries(LANDING_TARGETS)) {
    if (allowed.has(target.path)) choices.push({ value: value as LandingPage, label: target.label })
  }
  return choices
}
