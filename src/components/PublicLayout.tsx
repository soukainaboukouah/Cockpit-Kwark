import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { BrandLogo } from './ui'

/** Mise en page des pages publiques (sans compte) : en-tête de marque et pied de page. */
export function PublicLayout({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-h-full flex-col">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <BrandLogo size={32} />
          <div className="leading-tight">
            <p className="font-bold tracking-tight text-heading">KBoard</p>
            <p className="text-xs text-muted">Kwark</p>
          </div>
          <Link to="/connexion" className="ml-auto text-sm font-semibold text-periwinkle-pressed underline-offset-2 hover:underline">
            Se connecter
          </Link>
        </div>
      </header>
      <main className={`mx-auto w-full flex-1 px-4 py-8 sm:py-12 ${wide ? 'max-w-3xl' : 'max-w-2xl'}`}>{children}</main>
      <footer className="border-t border-line px-4 py-5 text-center text-xs text-muted">
        Kwark Éducation ·{' '}
        <Link to="/mentions-rgpd" className="font-semibold text-periwinkle-pressed underline-offset-2 hover:underline">
          Mention RGPD
        </Link>
      </footer>
    </div>
  )
}
