import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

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
  const dialogRef = useRef<HTMLDivElement>(null)

  // Élément qui avait le focus avant l'ouverture : il le retrouve à la fermeture.
  // (Relevé pendant l'affichage, avant que le champ « autoFocus » de la fenêtre ne prenne le focus.)
  const openerRef = useRef<HTMLElement | null>(null)
  const wasOpen = useRef(false)
  if (open && !wasOpen.current) openerRef.current = document.activeElement as HTMLElement | null
  wasOpen.current = open

  // « onClose » est le plus souvent une fonction recréée à chaque frappe dans un formulaire :
  // on la range dans une référence pour que l'effet ci-dessous ne dépende QUE de « open ».
  // (Sinon, à chaque caractère tapé, la fenêtre se « rouvrait » et le champ perdait le focus.)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return
    const dialog = dialogRef.current
    // Focus initial : un champ déjà marqué « autoFocus » le garde, sinon la fenêtre elle-même.
    if (dialog && !dialog.contains(document.activeElement)) dialog.focus()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onCloseRef.current()
        return
      }
      // Piège à focus : Tab et Maj+Tab restent à l'intérieur de la fenêtre.
      if (e.key !== 'Tab' || !dialog) return
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null)
      if (items.length === 0) {
        e.preventDefault()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (e.shiftKey && (active === first || active === dialog)) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && active === last) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = previousOverflow
      const opener = openerRef.current
      if (opener && document.contains(opener)) opener.focus()
    }
  }, [open])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-navy/50 p-4 sm:items-center">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full min-w-0 max-w-lg rounded-card border border-line bg-white shadow-[0_24px_64px_rgba(0,14,43,0.22)] outline-none"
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
