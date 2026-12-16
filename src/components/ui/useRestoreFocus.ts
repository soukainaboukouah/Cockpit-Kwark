import { useEffect, useRef, type RefObject } from 'react'

/**
 * Un bouton désactivé perd le focus (par exemple pendant l'enregistrement d'un choix). Quand il redevient actif,
 * on lui rend le focus s'il l'avait juste avant : la personne qui navigue au clavier ne se retrouve pas en haut de la page.
 */
export function useRestoreFocus(ref: RefObject<HTMLElement | null>, disabled: boolean) {
  const had = useRef(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const onFocus = () => {
      had.current = true
    }
    const onBlur = () =>
      queueMicrotask(() => {
        // Un blur provoqué par la désactivation ne compte pas : seul un vrai départ du focus l'oublie.
        if (!(el as HTMLButtonElement).disabled) had.current = false
      })
    el.addEventListener('focus', onFocus)
    el.addEventListener('blur', onBlur)
    return () => {
      el.removeEventListener('focus', onFocus)
      el.removeEventListener('blur', onBlur)
    }
  }, [ref])
  useEffect(() => {
    if (!disabled && had.current && document.activeElement === document.body) ref.current?.focus()
  }, [disabled, ref])
}
