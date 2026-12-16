import { useEffect, useRef } from 'react'

export const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Comportement commun des fenêtres modales (Modal) et des panneaux latéraux (Drawer) :
 * - le focus entre dans la fenêtre à l'ouverture et revient à l'élément d'origine à la fermeture ;
 * - Tab et Maj+Tab restent à l'intérieur (piège à focus) ;
 * - Échap ferme ;
 * - la page derrière ne défile plus.
 *
 * Renvoie la référence à poser sur l'élément `role="dialog"` (avec `tabIndex={-1}`).
 */
export function useDialogBehavior(open: boolean, onClose: () => void, kind: 'modal' | 'drawer' = 'modal') {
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
    // Indique aux toasts qu'une fenêtre est ouverte : ils passent en haut de l'écran pour ne pas
    // cacher ses boutons (voir index.css, .toast-region).
    document.body.setAttribute('data-dialog-open', kind)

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
      document.body.removeAttribute('data-dialog-open')
      const opener = openerRef.current
      if (opener && document.contains(opener)) opener.focus()
    }
  }, [open, kind])

  return dialogRef
}
