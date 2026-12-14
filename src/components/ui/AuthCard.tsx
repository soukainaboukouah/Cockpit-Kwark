import type { ReactNode } from 'react'
import { Card } from './Card'
import { BrandLogo } from './Logo'

/** Mise en page des écrans hors connexion (connexion, mot de passe…). */
export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <main className="flex min-h-full items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <BrandLogo size={52} className="mx-auto mb-3" />
          <p className="text-sm font-semibold tracking-[0.12em] text-periwinkle-pressed uppercase">Cockpit Kwark</p>
          <h1 className="mt-1 text-2xl">{title}</h1>
          {subtitle && <p className="mt-2 text-sm text-muted">{subtitle}</p>}
        </div>
        <Card padding="lg">{children}</Card>
      </div>
    </main>
  )
}
