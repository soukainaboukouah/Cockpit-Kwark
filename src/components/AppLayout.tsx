import { Menu } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import type { TicketNavState } from '../lib/ticketContext'
import { useAuth } from '../auth/AuthProvider'
import { navItemsFor, ROLE_LABELS } from '../lib/roles'
import { NAV_ICONS } from '../lib/navIcons'
import { fetchActiveProjects, onProjectsChanged } from '../lib/projects'
import { projectDotClass } from '../lib/tickets'
import type { Project } from '../types'
import { PendingWeeksBadge } from './timesheet/PendingWeeksBadge'
import { NotificationBell } from './NotificationBell'
import { UserMenu } from './UserMenu'
import { ReportButton } from './ReportButton'
import { BrandLogo, Sidebar, type SidebarSection } from './ui'

/** Mise en page de l'application connectée : menu latéral selon le rôle + contenu. */
export function AppLayout({ children }: { children?: ReactNode } = {}) {
  const { profile, signOut } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [projects, setProjects] = useState<Project[]>([])
  const location = useLocation()
  // « Ma feuille de temps » : le menu se replie tout seul pour laisser la largeur au tableau ; un bouton le déplie.
  const onTimesheet = location.pathname === '/feuille-de-temps'
  const [unfolded, setUnfolded] = useState(false)
  useEffect(() => setUnfolded(false), [onTimesheet])
  const compact = onTimesheet && !unfolded
  // Fiche ticket ouverte depuis « Mon travail » : c'est cette entrée du menu qui reste en surbrillance (pas « Tickets »).
  const menuOrigin = /^\/tickets\/\d+$/.test(location.pathname) ? ((location.state as TicketNavState | null)?.menu ?? null) : null

  // Liste « Mes projets » du menu : projets actifs visibles par la personne (la base filtre selon son rôle).
  const role = profile?.role
  useEffect(() => {
    if (role !== 'membre' && role !== 'super_admin') return
    let active = true
    const load = () =>
      fetchActiveProjects()
        .then((list) => active && setProjects(list))
        .catch(() => undefined) // le menu reste utilisable sans cette liste
    void load()
    const off = onProjectsChanged(load)
    return () => {
      active = false
      off()
    }
  }, [role])

  // Échap referme le menu mobile.
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  if (!profile) return null

  const sections: SidebarSection[] = [
    {
      title: 'Pilotage',
      items: navItemsFor(profile.role).map((item) => ({
        to: item.path,
        label: item.label,
        icon: NAV_ICONS[item.path],
        badge: item.path === '/feuilles-equipe' ? <PendingWeeksBadge /> : undefined,
        // Sur une fiche ticket venue d'une autre page, une seule entrée reste en surbrillance : celle d'où l'on vient.
        active: menuOrigin ? item.path === menuOrigin : undefined,
      })),
    },
    {
      title: 'Mes projets',
      items: projects.map((p) => ({ to: `/projets/${p.id}`, label: p.name, dotClass: projectDotClass(p.id) })),
    },
  ]

  const handleSignOut = async () => {
    setSigningOut(true)
    await signOut()
  }

  const sidebarProps = {
    sections,
    user: { name: profile.full_name || profile.email, role: ROLE_LABELS[profile.role] },
    profileTo: '/mon-profil',
    onSignOut: () => void handleSignOut(),
    signingOut,
  }

  return (
    <div className="flex min-h-full">
      {/* Menu fixe sur grand écran */}
      <aside className={`sticky top-0 hidden h-screen shrink-0 lg:block ${compact ? 'w-[4.5rem]' : 'w-64'}`}>
        <Sidebar {...sidebarProps} compact={compact} onToggleCompact={onTimesheet ? () => setUnfolded((v) => !v) : undefined} />
      </aside>

      {/* Menu coulissant sur mobile */}
      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-navy/50" onClick={() => setMenuOpen(false)} aria-hidden="true" />
          <aside className="relative h-full w-72 max-w-[85%] shadow-xl">
            <Sidebar {...sidebarProps} onNavigate={() => setMenuOpen(false)} onClose={() => setMenuOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-surface px-4 py-2.5 lg:px-8">
          <button
            onClick={() => setMenuOpen(true)}
            className="rounded-field p-2 text-ink hover:bg-periwinkle-soft lg:hidden"
            aria-label="Ouvrir le menu"
            aria-expanded={menuOpen}
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <BrandLogo size={28} className="lg:hidden" />
          <span className="font-bold tracking-tight text-heading lg:hidden">KBoard</span>
          {/* Cloche pour tout le monde : un collaborateur est prévenu de la réponse à sa feuille de temps et des fichiers ajoutés à ses demandes */}
          <div className="ml-auto flex items-center gap-2">
            <NotificationBell />
            <UserMenu onSignOut={() => void handleSignOut()} />
          </div>
        </header>
        <main className="flex-1 px-4 py-6 pb-24 sm:px-10 sm:py-8 sm:pb-24">
          {/* Largeur unique de toutes les pages : 1 280 px de contenu au plus, centré, marges de 40 px */}
          <div className="mx-auto w-full max-w-page">{children ?? <Outlet />}</div>
        </main>
      </div>
      <ReportButton />
    </div>
  )
}
