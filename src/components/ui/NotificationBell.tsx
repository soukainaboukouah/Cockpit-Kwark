import { Bell, CheckCheck } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Button } from './Button'
import { cx } from './cx'

export interface NotificationItem {
  id: string
  message: string
  createdAt: string
  read: boolean
}

function ago(iso: string) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (min < 1) return 'à l’instant'
  if (min < 60) return `il y a ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `il y a ${h} h`
  return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })
}

/**
 * Cloche de notifications : bouton avec compteur de non-lues + liste déroulante.
 * Composant d'affichage : les données et les actions viennent du parent (voir components/NotificationBell).
 */
export function NotificationBellView({
  items,
  unreadCount,
  loading = false,
  error,
  onSelect,
  onMarkAllRead,
}: {
  items: NotificationItem[]
  unreadCount: number
  loading?: boolean
  error?: string | null
  onSelect: (id: string) => void
  onMarkAllRead: () => void
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const panelId = useId()

  // Fermeture : Échap, clic à l'extérieur.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    const onClick = (e: MouseEvent) => root.current && !root.current.contains(e.target as Node) && setOpen(false)
    window.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onClick)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onClick)
    }
  }, [open])

  const label = unreadCount > 0 ? `Notifications, ${unreadCount} non lue${unreadCount > 1 ? 's' : ''}` : 'Notifications, aucune non lue'

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
        className="relative rounded-field p-2 text-ink hover:bg-periwinkle-soft"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger-ink px-1 text-[11px] font-bold text-white ring-2 ring-white"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>
      {/* Annonce aux lecteurs d'écran quand une nouvelle notification arrive. */}
      <span role="status" className="sr-only">
        {unreadCount > 0 ? `${unreadCount} notification${unreadCount > 1 ? 's' : ''} non lue${unreadCount > 1 ? 's' : ''}` : ''}
      </span>

      {open && (
        <div
          id={panelId}
          className="absolute right-0 top-full z-50 mt-2 w-[22rem] max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-card border border-line bg-white shadow-xl"
        >
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <h2 className="text-base">Notifications</h2>
            <Button variant="ghost" size="sm" disabled={unreadCount === 0} onClick={onMarkAllRead}>
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              Tout marquer comme lu
            </Button>
          </div>
          {error && <p className="px-4 py-3 text-sm text-danger-ink">{error}</p>}
          {!error && loading && items.length === 0 && <p className="px-4 py-6 text-center text-sm text-muted">Chargement…</p>}
          {!error && !loading && items.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted">Aucune notification pour l’instant.</p>}
          {items.length > 0 && (
            <ul className="max-h-96 divide-y divide-line overflow-y-auto">
              {items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false)
                      onSelect(n.id)
                    }}
                    className={cx('flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-periwinkle-soft', !n.read && 'bg-page')}
                  >
                    <span aria-hidden="true" className={cx('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-action')} />
                    <span className="min-w-0 flex-1">
                      <span className={cx('block text-sm break-words', n.read ? 'text-muted' : 'font-semibold text-navy')}>
                        {!n.read && <span className="sr-only">Non lue : </span>}
                        {n.message}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted">{ago(n.createdAt)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
