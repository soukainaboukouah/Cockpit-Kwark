import { useId, useState } from 'react'
import { niceScale } from './scale'

export interface BarDatum {
  key: string
  label: string
  value: number
  /** Texte complet de la valeur (lu au clavier et affiché dans l'info-bulle), ex. « 12 tickets ouverts ». */
  valueText: string
  /** Valeur courte affichée au bout de la barre, ex. « 12 » ou « 7,5 h ». */
  shortText: string
}

/**
 * Barres horizontales accessibles :
 *  - chaque barre est atteignable au clavier (Tab) et lue par les lecteurs d'écran (nom + valeur) ;
 *  - la valeur est écrite au bout de chaque barre ET dans une info-bulle au survol / au focus ;
 *  - l'axe porte son unité (titre de l'axe + graduations) ;
 *  - les couleurs sont celles du design system (contraste ≥ 3:1 sur fond blanc).
 */
export function BarChart({
  data,
  axisTitle,
  barClass = 'bg-action',
  integer = false,
  scaleValue = (v: number) => v,
  tickText = (v: number) => String(v),
}: {
  data: BarDatum[]
  axisTitle: string
  barClass?: string
  integer?: boolean
  /** Convertit la valeur de la donnée en valeur d'axe (ex. minutes → heures). */
  scaleValue?: (v: number) => number
  tickText?: (v: number) => string
}) {
  const [active, setActive] = useState<string | null>(null)
  const tipId = useId()
  const max = Math.max(0, ...data.map((d) => scaleValue(d.value)))
  const { top, ticks } = niceScale(max, { integer })
  const COLS = 'grid-cols-[minmax(0,6rem)_minmax(0,1fr)_4.75rem] sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_5rem]'

  return (
    <div>
      <div className="space-y-2" onMouseLeave={() => setActive(null)}>
        {data.map((d) => {
          const pct = top > 0 ? (scaleValue(d.value) / top) * 100 : 0
          const isActive = active === d.key
          return (
            <div
              key={d.key}
              role="group"
              tabIndex={0}
              aria-label={`${d.label} : ${d.valueText}`}
              aria-describedby={isActive ? tipId : undefined}
              onFocus={() => setActive(d.key)}
              onBlur={() => setActive((a) => (a === d.key ? null : a))}
              onMouseEnter={() => setActive(d.key)}
              className={`relative rounded-field px-1 py-1 ${isActive ? 'bg-periwinkle-soft' : ''}`}
            >
              <div className={`grid items-center gap-2 ${COLS}`} aria-hidden="true">
                <span className="truncate text-sm text-ink" title={d.label}>
                  {d.label}
                </span>
                <div className="h-5 overflow-hidden rounded-badge bg-neutral-soft">
                  <div className={`h-full rounded-badge ${barClass}`} style={{ width: `${pct}%`, minWidth: d.value > 0 ? '0.5rem' : 0 }} />
                </div>
                <span className="text-right text-sm font-semibold whitespace-nowrap text-navy tabular-nums">{d.shortText}</span>
              </div>
              {isActive && (
                <div id={tipId} role="tooltip" className="pointer-events-none absolute -top-9 left-1/2 z-10 max-w-[18rem] -translate-x-1/2 rounded-field bg-navy px-3 py-1.5 text-xs font-semibold text-white shadow-card">
                  <span className="block truncate">
                    {d.label} : {d.valueText}
                  </span>
                </div>
              )}
            </div>
          )
        })}
      </div>
      {/* Axe : graduations alignées sur la zone des barres, avec l'unité en titre. */}
      <div className={`mt-2 grid gap-2 px-1 ${COLS}`} aria-hidden="true">
        <span />
        <div className="relative h-5 border-t border-divider">
          {ticks.map((t) => (
            <span key={t} className="absolute top-1 -translate-x-1/2 text-xs text-muted tabular-nums" style={{ left: `${(t / top) * 100}%` }}>
              {tickText(t)}
            </span>
          ))}
        </div>
        <span />
      </div>
      <p className="mt-1 text-center text-xs font-semibold text-muted">{axisTitle}</p>
    </div>
  )
}
