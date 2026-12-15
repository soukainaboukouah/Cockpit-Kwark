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

/** Menu latéral : chaque entrée liste les rôles qui y ont accès. */
export const NAV_ITEMS: NavItem[] = [
  { path: '/helpdesk', label: 'Helpdesk', roles: ['collaborateur', 'super_admin'] },
  { path: '/mes-demandes', label: 'Mes demandes', roles: ['collaborateur', 'super_admin'] },
  { path: '/projets', label: 'Projets', roles: ['membre', 'super_admin'] },
  { path: '/tickets', label: 'Tickets', roles: ['membre', 'super_admin'] },
  { path: '/feuille-de-temps', label: 'Ma feuille de temps', roles: ['collaborateur', 'membre', 'super_admin'] },
  { path: '/feuilles-equipe', label: 'Feuilles de l’équipe', roles: ['super_admin'] },
  { path: '/tableau-de-bord', label: 'Tableau de bord', roles: ['membre', 'super_admin'] },
  { path: '/journal-ia', label: 'Journal de l’IA', roles: ['super_admin'] },
  { path: '/administration', label: 'Administration', roles: ['super_admin'] },
]

export function navItemsFor(role: Role): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role))
}

/** Page d'accueil selon le rôle (première entrée du menu). */
export function homePathFor(role: Role): string {
  return navItemsFor(role)[0]?.path ?? '/connexion'
}
