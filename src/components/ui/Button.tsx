import type { ButtonHTMLAttributes } from 'react'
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
  secondary: 'border border-divider bg-white text-ink hover:bg-periwinkle-soft active:bg-periwinkle-soft',
  ghost: 'text-ink hover:bg-periwinkle-soft active:bg-periwinkle-soft',
  // Actions destructrices : fond #B4232A + texte blanc (6,5:1)
  danger: 'bg-danger-ink text-white hover:bg-[#8f1b21] active:bg-[#8f1b21]',
}

/** Classes d'un bouton, pour habiller un lien (<a>, <Link>) comme un bouton. */
export function buttonClass(variant: ButtonVariant = 'primary', size: 'sm' | 'md' = 'md', className?: string) {
  return cx(
    'inline-flex items-center justify-center gap-2 rounded-button font-semibold transition-colors',
    size === 'sm' ? 'px-3 py-1.5 text-sm' : 'px-5 py-2.5 text-sm',
    'disabled:cursor-not-allowed disabled:opacity-60 disabled:shadow-none',
    variants[variant],
    className,
  )
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className,
  children,
  disabled,
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: 'sm' | 'md'; loading?: boolean }) {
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
