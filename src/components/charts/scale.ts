import { useEffect, useRef, useState } from 'react'

/** Échelle « propre » pour un axe : graduations régulières (1, 2, 5 × 10^k) de 0 jusqu'à au moins `max`. */
export function niceScale(max: number, { integer = false, maxTicks = 5 } = {}): { top: number; ticks: number[] } {
  const safeMax = max > 0 ? max : 1
  const rough = safeMax / (maxTicks - 1)
  const pow = 10 ** Math.floor(Math.log10(rough))
  let step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? pow * 10
  if (integer) step = Math.max(1, Math.ceil(step))
  const top = Math.ceil(safeMax / step) * step
  const ticks: number[] = []
  for (let v = 0; v <= top + step / 1000; v += step) ticks.push(Math.round(v * 1000) / 1000)
  return { top, ticks }
}

/** Largeur d'un conteneur, mise à jour quand la fenêtre change (graphique à la taille réelle de l'écran). */
export function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T | null>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setWidth(Math.floor(el.getBoundingClientRect().width))
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, width]
}
