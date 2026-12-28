import { CheckCircle2, Info, X, XCircle } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { cx } from './cx'

export type ToastTone = 'success' | 'error' | 'info'

export interface ToastOptions {
  /** Bouton d'action dans le toast, ex. « Annuler ». Le toast se ferme après le clic. */
  action?: { label: string; onClick: () => void }
  /** Durée d'affichage en millisecondes (8 s avec une action, 5 s sinon, 8 s pour une erreur). */
  duration?: number
}

interface ToastItem extends ToastOptions {
  id: number
  tone: ToastTone
  message: string
}

interface ToastApi {
  success: (message: string, options?: ToastOptions) => number
  error: (message: string, options?: ToastOptions) => number
  info: (message: string, options?: ToastOptions) => number
  dismiss: (id: number) => void
}

const ToastContext = createContext<ToastApi | null>(null)

/** Affiche une confirmation (« Ticket placé dans la corbeille · Annuler ») ou une erreur lisible. */
export function useToast(): ToastApi {
  const api = useContext(ToastContext)
  if (!api) throw new Error('useToast doit être utilisé dans un <ToastProvider>.')
  return api
}

const MAX_VISIBLE = 4

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const nextId = useRef(1)

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), [])

  const api = useMemo<ToastApi>(() => {
    const show = (tone: ToastTone) => (message: string, options?: ToastOptions) => {
      const id = nextId.current++
      setToasts((list) => [...list, { id, tone, message, ...options }].slice(-MAX_VISIBLE))
      return id
    }
    return { success: show('success'), error: show('error'), info: show('info'), dismiss }
  }, [dismiss])

  const polite = toasts.filter((t) => t.tone !== 'error')
  const assertive = toasts.filter((t) => t.tone === 'error')

  return (
    <ToastContext.Provider value={api}>
      {children}
      {/*
        Deux zones « vivantes » toujours présentes : les lecteurs d'écran annoncent ce qui y apparaît.
        Les erreurs sont annoncées tout de suite (alert), le reste poliment (status).
      */}
      <div className="toast-region pointer-events-none fixed inset-x-0 bottom-20 z-70 flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-6 sm:items-end">
        <div role="status" aria-live="polite" className="flex w-full flex-col items-center gap-2 sm:items-end">
          {polite.map((t) => (
            <ToastCard key={t.id} toast={t} onDismiss={dismiss} />
          ))}
        </div>
        <div role="alert" aria-live="assertive" className="flex w-full flex-col items-center gap-2 sm:items-end">
          {assertive.map((t) => (
            <ToastCard key={t.id} toast={t} onDismiss={dismiss} />
          ))}
        </div>
      </div>
    </ToastContext.Provider>
  )
}

const TONES: Record<ToastTone, { box: string; Icon: typeof Info; iconClass: string; actionClass: string }> = {
  // Succès et information : fond navy, texte blanc ; l'action en menthe (contraste très élevé sur navy).
  success: { box: 'bg-floating text-white', Icon: CheckCircle2, iconClass: 'text-mint', actionClass: 'text-mint hover:bg-navy-active' },
  info: { box: 'bg-floating text-white', Icon: Info, iconClass: 'text-sky', actionClass: 'text-mint hover:bg-navy-active' },
  // Erreur : fond rouge foncé, texte blanc (6,5:1).
  error: { box: 'bg-danger-fill text-white', Icon: XCircle, iconClass: 'text-white', actionClass: 'text-white hover:bg-danger-hover' },
}

function ToastCard({ toast, onDismiss }: { toast: ToastItem; onDismiss: (id: number) => void }) {
  const { box, Icon, iconClass, actionClass } = TONES[toast.tone]
  const duration = toast.duration ?? (toast.action || toast.tone === 'error' ? 8000 : 5000)

  // Le minuteur s'arrête quand la souris ou le clavier est sur le toast : on a le temps de lire et de cliquer.
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    if (paused) return
    const timer = window.setTimeout(() => onDismiss(toast.id), duration)
    return () => window.clearTimeout(timer)
  }, [paused, duration, toast.id, onDismiss])

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={cx(
        'pointer-events-auto flex w-full max-w-md animate-toast-in items-start gap-3 rounded-field py-2.5 pl-4 pr-2 text-sm font-medium shadow-popover',
        box,
      )}
    >
      <Icon className={cx('mt-2 h-4 w-4 shrink-0', iconClass)} aria-hidden="true" />
      <p className="min-w-0 flex-1 break-words py-2">{toast.message}</p>
      {toast.action && (
        <button
          type="button"
          onClick={() => {
            toast.action?.onClick()
            onDismiss(toast.id)
          }}
          className={cx('min-h-9 shrink-0 rounded-field px-3 font-bold underline underline-offset-2', actionClass)}
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Fermer la notification"
        className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-field', actionClass)}
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  )
}
