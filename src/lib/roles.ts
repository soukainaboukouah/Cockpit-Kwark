import type { Role } from '../types'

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

/** Page d'arrivée : « Mon travail » pour l'équipe, le Helpdesk pour un collaborateur. */
export function homePathFor(role: Role): string {
  return role === 'collaborateur' ? '/helpdesk' : '/mon-travail'
}
