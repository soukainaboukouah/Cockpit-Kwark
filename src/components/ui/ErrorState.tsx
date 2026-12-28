import { RefreshCw, XCircle } from 'lucide-react'
import { Button } from './Button'
import { cx } from './cx'

/**
 * État d'erreur d'un écran qui charge des données : un message compréhensible par tout le monde
 * (jamais de texte technique) et un bouton « Réessayer ».
 */
export function ErrorState({
  title = 'Impossible d’afficher ces informations',
  message = 'Un problème est survenu pendant le chargement. Vérifiez votre connexion internet puis réessayez.',
  onRetry,
  retrying = false,
  className,
}: {
  title?: string
  message?: string
  onRetry?: () => void
  retrying?: boolean
  className?: string
}) {
  return (
    <div role="alert" className={cx('flex flex-col items-center rounded-card border border-danger/40 bg-danger-soft px-6 py-12 text-center', className)}>
      <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-surface text-danger-ink">
        <XCircle className="h-6 w-6" aria-hidden="true" />
      </span>
      <p className="text-lg font-bold tracking-tight text-heading">{title}</p>
      <p className="mt-1 max-w-md text-sm text-danger-ink">{message}</p>
      {onRetry && (
        <Button className="mt-5" variant="secondary" onClick={onRetry} loading={retrying}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" /> Réessayer
        </Button>
      )}
    </div>
  )
}
