import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { applyTheme, saveTheme } from '../lib/theme'
import type { ThemeChoice } from '../types'
import { ChipGroup, cx, Popover, useToast } from './ui'
import { avatarTone, initialsOf } from './ui/Avatar'

const THEMES: { value: ThemeChoice; label: string }[] = [
  { value: 'clair', label: 'Clair' },
  { value: 'sombre', label: 'Sombre' },
  { value: 'systeme', label: 'Système' },
]

/** Menu du compte (en haut à droite) : mon profil, apparence, se déconnecter. */
export function UserMenu({ onSignOut }: { onSignOut: () => void }) {
  const { profile, refreshProfile } = useAuth()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  // Choix affiché tout de suite, avant la réponse de la base.
  const [pending, setPending] = useState<ThemeChoice | null>(null)
  const anchor = useRef<HTMLButtonElement>(null)
  if (!profile) return null
  const name = profile.full_name || profile.email

  const choose = async (theme: ThemeChoice) => {
    setPending(theme)
    applyTheme(theme)
    const failure = await saveTheme(profile.id, theme)
    if (failure) {
      applyTheme(profile.theme)
      toast.error(failure)
    } else {
      await refreshProfile(true)
    }
    setPending(null)
  }

  return (
    <>
      <button ref={anchor} type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="relative rounded-full">
        {/* Initiales puis « Mon compte » : le nom accessible contient le texte affiché (WCAG 2.5.3) */}
        <span className={cx('inline-flex size-9 items-center justify-center rounded-full text-xs font-bold', avatarTone(name))}>{initialsOf(name)}</span>
        <span className="sr-only"> · Mon compte</span>
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchorRef={anchor} label="Mon compte" align="end">
        <p className="truncate text-sm font-bold text-heading">{name}</p>
        <Link to="/mon-profil" onClick={() => setOpen(false)} className="mt-1 block rounded-field py-2 text-sm font-medium text-periwinkle-pressed hover:underline">
          Mon profil
        </Link>
        <div className="mt-1">
          <ChipGroup label="Apparence" value={pending ?? profile.theme} options={THEMES} onChange={(t) => void choose(t as ThemeChoice)} />
        </div>
        <p className="mt-2 text-xs text-muted">« Système » suit le réglage de votre ordinateur. Le choix est gardé sur tous vos appareils.</p>
        <button type="button" onClick={onSignOut} className="mt-2 block w-full rounded-field py-2 text-left text-sm font-medium text-periwinkle-pressed hover:underline">
          Se déconnecter
        </button>
      </Popover>
    </>
  )
}
