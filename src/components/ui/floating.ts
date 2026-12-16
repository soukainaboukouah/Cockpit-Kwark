import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

export type FloatingAlign = 'start' | 'end'

const MARGIN = 8
const GAP = 6

/**
 * Place un élément flottant (menu, popover) sous son point d'ancrage, en `position: fixed`.
 * - il passe au-dessus de l'ancre s'il manque de la place en bas ;
 * - il ne sort jamais de l'écran (marge de 8 px) ;
 * - il se replace quand la fenêtre est redimensionnée, quand la page défile (même dans un
 *   tableau qui défile) ou quand son propre contenu change de taille.
 * La position est calculée avant l'affichage : aucun saut visible.
 */
export function useAnchoredPosition(
  open: boolean,
  anchorRef: RefObject<HTMLElement | null>,
  floatingRef: RefObject<HTMLElement | null>,
  align: FloatingAlign = 'start',
) {
  const [pos, setPos] = useState({ top: 0, left: 0 })

  useLayoutEffect(() => {
    if (!open) return
    const update = () => {
      const anchor = anchorRef.current
      const floating = floatingRef.current
      if (!anchor || !floating) return
      const r = anchor.getBoundingClientRect()
      const w = floating.offsetWidth
      const h = floating.offsetHeight
      const vw = document.documentElement.clientWidth
      const vh = window.innerHeight
      let top = r.bottom + GAP
      if (top + h > vh - MARGIN && r.top - GAP - h >= MARGIN) top = r.top - GAP - h
      top = Math.max(MARGIN, Math.min(top, vh - h - MARGIN))
      let left = align === 'end' ? r.right - w : r.left
      left = Math.max(MARGIN, Math.min(left, vw - w - MARGIN))
      setPos((p) => (p.top === top && p.left === left ? p : { top, left }))
    }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    if (observer && floatingRef.current) observer.observe(floatingRef.current)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
      observer?.disconnect()
    }
  }, [open, anchorRef, floatingRef, align])

  return pos
}

/** Ferme un élément flottant au clic en dehors (de lui et de son déclencheur). */
export function useOutsidePress(open: boolean, refs: Array<RefObject<HTMLElement | null>>, onDismiss: () => void) {
  const onDismissRef = useRef(onDismiss)
  onDismissRef.current = onDismiss
  const refsRef = useRef(refs)
  refsRef.current = refs
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (refsRef.current.some((r) => r.current?.contains(target))) return
      onDismissRef.current()
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])
}
