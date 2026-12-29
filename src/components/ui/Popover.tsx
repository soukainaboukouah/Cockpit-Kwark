import { useEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { cx } from './cx'
import { useAnchoredPosition, useOutsidePress, type FloatingAlign } from './floating'
import { FOCUSABLE } from './useDialogBehavior'

/**
 * Petit panneau flottant sous un élément (saisie de temps, commentaire d'une case…).
 * Il n'est pas modal : la page reste utilisable. Échap ou un clic en dehors le ferme, et le focus
 * revient à l'élément d'ancrage. Le focus entre dans le panneau à l'ouverture ; Tab au-delà du
 * dernier champ (ou Maj+Tab avant le premier) le ferme aussi, pour ne jamais laisser un panneau orphelin.
 */
export function Popover({
  open,
  onClose,
  anchorRef,
  label,
  align = 'start',
  className,
  children,
}: {
  open: boolean
  onClose: () => void
  /** Élément sous lequel le panneau s'affiche (bouton, case de la grille…). */
  anchorRef: RefObject<HTMLElement | null>
  /** Nom du panneau pour les lecteurs d'écran. */
  label: string
  align?: FloatingAlign
  className?: string
  children: ReactNode
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  const pos = useAnchoredPosition(open, anchorRef, panelRef, align)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useOutsidePress(open, [anchorRef, panelRef], onClose)

  // Focus : premier champ du panneau (ou le panneau). Au retour, l'élément d'ancrage le retrouve.
  useEffect(() => {
    if (!open) return
    const panel = panelRef.current
    const anchor = anchorRef.current
    const first = panel?.querySelector<HTMLElement>(FOCUSABLE)
    ;(first ?? panel)?.focus()
    return () => {
      if (anchor && document.contains(anchor)) anchor.focus()
    }
  }, [open, anchorRef])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onClose()
      return
    }
    if (e.key !== 'Tab') return
    const items = Array.from(panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter((el) => el.offsetParent !== null)
    if (items.length === 0) return
    const active = document.activeElement
    if ((!e.shiftKey && active === items[items.length - 1]) || (e.shiftKey && (active === items[0] || active === panelRef.current))) {
      e.preventDefault()
      onClose()
    }
  }

  if (!open) return null
  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      style={{ top: pos.top, left: pos.left }}
      className={cx(
        'fixed z-60 w-72 max-w-[calc(100vw-1rem)] rounded-xl border border-line bg-surface p-4 shadow-popover outline-none',
        className,
      )}
    >
      {children}
    </div>,
    document.body,
  )
}
