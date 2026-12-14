import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { navItemsFor, ROLE_LABELS } from '../lib/roles'
import { cx } from './ui'

/** Mise en page de l'application connectée : menu latéral selon le rôle + contenu. */
export function AppLayout() {
  const { profile, signOut } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  if (!profile) return null

  const items = navItemsFor(profile.role)

  const handleSignOut = async () => {
    setSigningOut(true)
    await signOut()
  }

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-5 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 font-bold text-white">K</div>
        <span className="text-base font-semibold text-white">Cockpit Kwark</span>
      </div>
      <nav className="flex-1 space-y-1 px-3" aria-label="Menu principal">
        {items.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            onClick={() => setMenuOpen(false)}
            className={({ isActive }) =>
              cx(
                'block rounded-lg px-3 py-2 text-sm font-medium transition',
                isActive ? 'bg-slate-800 text-white' : 'text-slate-300 hover:bg-slate-800/60 hover:text-white',
              )
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-slate-800 px-5 py-4">
        <p className="truncate text-sm font-medium text-white">{profile.full_name || profile.email}</p>
        <p className="truncate text-xs text-slate-400">{profile.email}</p>
        <span className="mt-2 inline-block rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
          {ROLE_LABELS[profile.role]}
        </span>
        <button
          onClick={() => void handleSignOut()}
          disabled={signingOut}
          className="mt-3 block w-full rounded-lg px-3 py-2 text-left text-sm text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-60"
        >
          {signingOut ? 'Déconnexion…' : 'Se déconnecter'}
        </button>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-full">
      {/* Menu fixe sur grand écran */}
      <aside className="hidden w-64 shrink-0 bg-slate-900 lg:block">{sidebar}</aside>

      {/* Menu coulissant sur mobile */}
      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setMenuOpen(false)} />
          <aside className="relative h-full w-64 bg-slate-900">{sidebar}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          <button
            onClick={() => setMenuOpen(true)}
            className="rounded-md p-2 text-slate-700 hover:bg-slate-100"
            aria-label="Ouvrir le menu"
          >
            <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path d="M2 4.75A.75.75 0 0 1 2.75 4h14.5a.75.75 0 0 1 0 1.5H2.75A.75.75 0 0 1 2 4.75Zm0 5A.75.75 0 0 1 2.75 9h14.5a.75.75 0 0 1 0 1.5H2.75A.75.75 0 0 1 2 9.75Zm0 5a.75.75 0 0 1 .75-.75h14.5a.75.75 0 0 1 0 1.5H2.75a.75.75 0 0 1-.75-.75Z" />
            </svg>
          </button>
          <span className="font-semibold">Cockpit Kwark</span>
        </header>
        <main className="flex-1 px-4 py-6 sm:px-8 sm:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
