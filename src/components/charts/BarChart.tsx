import { useId, useState } from 'react'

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
 * Barres horizontales accessibles, sur toute la largeur : libellé | barre | valeur.
 *  - la barre la plus longue occupe toute la largeur disponible, les autres sont proportionnelles ;
 *  - pas d'axe gradué : la valeur est écrite au bout de chaque barre (avec son unité) ET dans une info-bulle
 *    au survol / au focus ; l'unité est rappelée sous le graphique ;
 *  - chaque barre est atteignable au clavier (Tab) et lue par les lecteurs d'écran (nom + valeur) ;
 *  - les couleurs sont celles du design system (contraste ≥ 3:1 sur fond blanc).
 */
export function BarChart({
  data,
  axisTitle,
  barClass = 'bg-action',
}: {
  data: BarDatum[]
  /** Unité de la valeur, rappelée sous le graphique (ex. « Nombre de tickets ouverts »). */
  axisTitle: string
  barClass?: string
}) {
  const [active, setActive] = useState<string | null>(null)
  const tipId = useId()
  const max = Math.max(0, ...data.map((d) => d.value))
  const COLS = 'grid-cols-[minmax(0,6rem)_minmax(0,1fr)_4.75rem] sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_5rem]'

  return (
    <div>
      <div className="space-y-2" onMouseLeave={() => setActive(null)}>
        {data.map((d) => {
          const pct = max > 0 ? (d.value / max) * 100 : 0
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
                <span className="text-right text-sm font-semibold whitespace-nowrap text-heading tabular-nums">{d.shortText}</span>
              </div>
              {isActive && (
                <div id={tipId} role="tooltip" className="pointer-events-none absolute -top-9 left-1/2 z-10 max-w-[18rem] -translate-x-1/2 rounded-field bg-floating px-3 py-1.5 text-xs font-semibold text-white shadow-card">
                  <span className="block truncate">
                    {d.label} : {d.valueText}
                  </span>
                </div>
              )}
            </div>
          )
        })}
      </div>
      <p className="mt-3 text-center text-xs font-semibold text-muted">{axisTitle}</p>
    </div>
  )
}
