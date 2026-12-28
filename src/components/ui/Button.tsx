import type { ComponentPropsWithRef } from 'react'
import { cx } from './cx'
import { Spinner } from './Loader'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'

/*
 * Bouton principal : fond #3D57D9 + texte blanc (5,9:1). Survol et clic : #2E46B8 (7,8:1).
 * Le periwinkle #6580F7 n'est jamais un fond de texte blanc (voir docs/accessibilite.md).
 */
const variants: Record<ButtonVariant, string> = {
  primary:
    'bg-action text-white shadow-primary hover:bg-action-hover active:bg-action-hover',
  secondary: 'border border-divider bg-surface text-ink hover:bg-periwinkle-soft active:bg-periwinkle-soft',
  ghost: 'text-ink hover:bg-periwinkle-soft active:bg-periwinkle-soft',
  // Actions destructrices : fond #B4232A + texte blanc (6,5:1)
  danger: 'bg-danger-fill text-white hover:bg-danger-hover active:bg-danger-hover',
}

/**
 * Trois hauteurs seulement : `lg` 44 px (action principale), `md` 36 px (boutons secondaires, filtres, barres d'outils),
 * `sm` 32 px (actions dans une ligne de tableau, onglets). Sans `size`, le bouton principal et le bouton dangereux sont en `lg`,
 * les autres en `md`.
 */
export type ButtonSize = 'sm' | 'md' | 'lg'
const sizes: Record<ButtonSize, string> = {
  sm: 'min-h-8 px-3 py-1 text-sm',
  md: 'min-h-9 px-4 py-1.5 text-sm',
  lg: 'min-h-11 px-5 py-2.5 text-sm',
}

/** Classes d'un bouton, pour habiller un lien (<a>, <Link>) comme un bouton. */
export function buttonClass(variant: ButtonVariant = 'primary', size?: ButtonSize, className?: string) {
  return cx(
    'inline-flex items-center justify-center gap-2 rounded-button font-semibold transition-colors',
    sizes[size ?? (variant === 'primary' || variant === 'danger' ? 'lg' : 'md')],
    'disabled:cursor-not-allowed disabled:opacity-60 disabled:shadow-none',
    variants[variant],
    className,
  )
}

export function Button({
  variant = 'primary',
  size,
  loading = false,
  className,
  children,
  disabled,
  type = 'button',
  ...props
}: ComponentPropsWithRef<'button'> & { variant?: ButtonVariant; size?: ButtonSize; loading?: boolean }) {
  return (
    <button
      type={type}
      {...props}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass(variant, size, className)}
    >
      {loading && <Spinner className="h-4 w-4" />}
      {children}
    </button>
  )
}
