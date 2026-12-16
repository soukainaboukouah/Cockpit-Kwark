import { Briefcase, CircleHelp, Clock, FolderKanban, LayoutDashboard, ListChecks, Settings, Ticket, Users, type LucideIcon } from 'lucide-react'

/** Icône de chaque entrée du menu (purement visuel : les accès par rôle restent dans roles.ts). */
export const NAV_ICONS: Record<string, LucideIcon> = {
  '/mon-travail': Briefcase,
  '/helpdesk': CircleHelp,
  '/mes-demandes': ListChecks,
  '/projets': FolderKanban,
  '/tickets': Ticket,
  '/feuille-de-temps': Clock,
  '/feuilles-equipe': Users,
  '/tableau-de-bord': LayoutDashboard,
  '/administration': Settings,
}
