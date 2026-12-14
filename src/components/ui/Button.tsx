import type { ButtonHTMLAttributes } from 'react'
import { cx } from './cx'
import { Spinner } from './Loader'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost'

/*
 * Bouton principal : texte navy sur periwinkle (5,5:1) car le blanc ne donnerait que 3,5:1,
 * sous le seuil WCAG AA. Au clic, le fond devient #3D57D9 et le texte passe en blanc (5,9:1).
 */
const variants: Record<ButtonVariant, string> = {
  primary:
    'bg-periwinkle text-navy shadow-primary hover:bg-periwinkle-hover active:bg-periwinkle-pressed active:text-white',
  secondary: 'border border-field bg-white text-ink hover:bg-periwinkle-soft active:bg-periwinkle-soft',
  ghost: 'text-ink hover:bg-periwinkle-soft active:bg-periwinkle-soft',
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
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-button font-semibold transition-colors',
        size === 'sm' ? 'px-3 py-1.5 text-sm' : 'px-5 py-2.5 text-sm',
        'disabled:cursor-not-allowed disabled:opacity-60 disabled:shadow-none',
        variants[variant],
        className,
      )}
    >
      {loading && <Spinner className="h-4 w-4" />}
      {children}
    </button>
  )
}
