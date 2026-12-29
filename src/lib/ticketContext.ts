import { useEffect } from 'react'
import { useLocation, type NavigateFunction } from 'react-router-dom'
import type { MouseEvent } from 'react'

/**
 * Contexte transmis à la fiche d'un ticket quand on l'ouvre depuis une liste : d'où l'on vient (pour le fil d'Ariane,
 * le bouton retour et la surbrillance du menu) et l'ordre des tickets de cette vue (pour « précédent / suivant »).
 */
export interface TicketNavState {
  /** Adresse complète de la vue quittée (avec ses filtres), ex. « /projets/…?vue=sprint&priorite=haute ». */
  from: string
  /** Libellé du premier maillon du fil d'Ariane : « Tickets », « Mon travail », « Mes demandes »… */
  fromLabel: string
  /** Menu à mettre en surbrillance : adresse d'une entrée du menu latéral (ex. « /mon-travail »). */
  menu?: string
  /** Précision après « 3 / 9 », ex. « dans le sprint ». */
  scope?: string
  /** Numéros des tickets de la vue, dans l'ordre affiché. */
  numbers?: number[]
}

const INTERACTIVE = 'a, button, input, select, textarea, label, summary, [role="menu"], [role="menuitem"], [role="dialog"]'
const scrollKey = (url: string) => `cockpit:scroll:${url}`

/** Retient la position de défilement de la vue qu'on quitte. */
export function rememberScroll(url: string) {
  try {
    sessionStorage.setItem(scrollKey(url), String(window.scrollY))
  } catch {
    /* stockage indisponible : on perd seulement la position */
  }
}

/** Rend le défilement d'origine quand on revient sur une vue (appeler quand ses données sont affichées). */
export function useScrollRestore(ready: boolean) {
  const { pathname, search } = useLocation()
  useEffect(() => {
    if (!ready) return
    const key = scrollKey(pathname + search)
    let saved: string | null = null
    try {
      saved = sessionStorage.getItem(key)
      sessionStorage.removeItem(key)
    } catch {
      return
    }
    if (saved !== null) requestAnimationFrame(() => window.scrollTo(0, Number(saved)))
  }, [ready, pathname, search])
}

/**
 * Rend toute une ligne ou une carte cliquable : clic = ouvrir, Ctrl/Cmd + clic ou clic molette = nouvel onglet.
 * Les boutons, liens et menus à l'intérieur gardent leur propre action.
 */
export function rowLinkProps(navigate: NavigateFunction, to: string, state: TicketNavState) {
  const inside = (e: MouseEvent) => !!(e.target as HTMLElement).closest(INTERACTIVE)
  return {
    onClick: (e: MouseEvent) => {
      if (e.button !== 0 || e.defaultPrevented || inside(e)) return
      if (e.ctrlKey || e.metaKey) return void window.open(to, '_blank', 'noopener')
      rememberScroll(state.from)
      navigate(to, { state })
    },
    onAuxClick: (e: MouseEvent) => {
      if (e.button !== 1 || inside(e)) return
      e.preventDefault()
      window.open(to, '_blank', 'noopener')
    },
  }
}
