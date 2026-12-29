import { X } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { useDialogBehavior } from './useDialogBehavior'

export function Modal({
  title,
  open,
  onClose,
  children,
}: {
  title: string
  open: boolean
  onClose: () => void
  children: ReactNode
}) {
  const titleId = useId()
  // Focus, piège à focus, Échap : voir useDialogBehavior (commun avec le panneau latéral).
  const dialogRef = useDialogBehavior(open, onClose)

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-navy/50 p-4 sm:items-center">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full min-w-0 max-w-lg rounded-card border border-line bg-surface shadow-dialog outline-none"
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-4 sm:px-6">
          <h2 id={titleId} className="min-w-0 break-words text-lg">
            {title}
          </h2>
          <button
            onClick={onClose}
            className="ml-2 shrink-0 rounded-field p-1.5 text-muted hover:bg-periwinkle-soft hover:text-ink"
            aria-label="Fermer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="min-w-0 px-4 py-5 sm:px-6">{children}</div>
      </div>
    </div>
  )
}
