import { Menu } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Outlet } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { navItemsFor, ROLE_LABELS } from '../lib/roles'
import { NAV_ICONS } from '../lib/navIcons'
import { BrandLogo, Sidebar, type SidebarSection } from './ui'

/** Mise en page de l'application connectée : menu latéral selon le rôle + contenu. */
export function AppLayout() {
  const { profile, signOut } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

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
      items: navItemsFor(profile.role).map((item) => ({ to: item.path, label: item.label, icon: NAV_ICONS[item.path] })),
    },
  ]

  const handleSignOut = async () => {
    setSigningOut(true)
    await signOut()
  }

  const sidebarProps = {
    sections,
    user: { name: profile.full_name || profile.email, role: ROLE_LABELS[profile.role] },
    onSignOut: () => void handleSignOut(),
    signingOut,
  }

  return (
    <div className="flex min-h-full">
      {/* Menu fixe sur grand écran */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 lg:block">
        <Sidebar {...sidebarProps} />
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
        <header className="flex items-center gap-3 border-b border-line bg-white px-4 py-3 lg:hidden">
          <button
            onClick={() => setMenuOpen(true)}
            className="rounded-field p-2 text-ink hover:bg-periwinkle-soft"
            aria-label="Ouvrir le menu"
            aria-expanded={menuOpen}
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <BrandLogo size={28} />
          <span className="font-bold tracking-tight text-navy">Cockpit Kwark</span>
        </header>
        <main className="flex-1 px-4 py-6 sm:px-8 sm:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
