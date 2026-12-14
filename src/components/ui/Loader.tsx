import { Loader2 } from 'lucide-react'
import { cx } from './cx'

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx('h-5 w-5 animate-spin', className)} aria-hidden="true" />
}

/** Indicateur de chargement. `fullPage` le centre sur toute la hauteur de l'écran. */
export function Loader({
  label = 'Chargement…',
  fullPage = false,
  className,
}: {
  label?: string
  fullPage?: boolean
  className?: string
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cx('flex items-center justify-center gap-3 text-muted', fullPage ? 'min-h-full p-6' : 'py-12', className)}
    >
      <Spinner className="text-periwinkle-pressed" />
      <span className="text-sm font-medium">{label}</span>
    </div>
  )
}
