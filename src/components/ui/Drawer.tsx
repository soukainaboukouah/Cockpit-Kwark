import { X } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { useDialogBehavior } from './useDialogBehavior'

/**
 * Panneau latéral à droite (560 px, toute la hauteur) : « Ajouter une ligne », « Signaler »…
 * En-tête et pied de page fixes, le contenu défile. Même comportement clavier que Modal :
 * focus piégé dans le panneau, Échap ferme, le focus revient à l'élément d'origine.
 */
export function Drawer({
  title,
  subtitle,
  open,
  onClose,
  footer,
  children,
}: {
  title: string
  subtitle?: string
  open: boolean
  onClose: () => void
  /** Boutons du pied de page (Annuler, Valider) : toujours visibles, même si le contenu défile. */
  footer?: ReactNode
  children: ReactNode
}) {
  const titleId = useId()
  const panelRef = useDialogBehavior(open, onClose, 'drawer')

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-navy/45">
      {/* Clic sur la zone assombrie = fermer (la touche Échap fait la même chose au clavier). */}
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex h-full w-full max-w-drawer min-w-0 flex-col bg-surface shadow-dialog outline-none"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 id={titleId} className="break-words text-xl">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-field bg-neutral-soft text-ink hover:bg-periwinkle-soft"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-3 border-t border-line px-4 py-4 sm:px-6">{footer}</div>}
      </div>
    </div>
  )
}
