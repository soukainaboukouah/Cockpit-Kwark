import { useState } from 'react'
import { niceScale, useWidth } from './scale'

export interface LinePoint {
  key: string
  /** Étiquette de l'axe horizontal (courte), ex. « 14/12 ». */
  label: string
  /** Texte complet lu au clavier / affiché dans l'info-bulle, ex. « Semaine du 14 décembre ». */
  fullLabel: string
  a: number
  b: number
}

const H = 260
const M = { top: 16, right: 16, bottom: 44, left: 40 }

/**
 * Deux courbes (ici « créés » et « résolus ») sur une même échelle, accessibles :
 *  - une zone par semaine, atteignable au clavier (Tab, flèches gauche/droite) et au survol ;
 *  - chaque courbe a sa couleur ET sa forme (trait plein + ronds / pointillés + carrés), pas seulement la couleur ;
 *  - axes avec unités ; valeurs lisibles dans l'info-bulle et lues par les lecteurs d'écran.
 */
export function LineChart({
  data,
  aName,
  bName,
  aNameOne = aName,
  bNameOne = bName,
  yTitle,
  xTitle,
}: {
  data: LinePoint[]
  aName: string
  bName: string
  /** Formes au singulier, utilisées avec 0 ou 1 (ex. « Résolu » pour « Résolus »). */
  aNameOne?: string
  bNameOne?: string
  yTitle: string
  xTitle: string
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [active, setActive] = useState<number | null>(null)
  const w = Math.max(width, 260)
  const plotW = w - M.left - M.right
  const plotH = H - M.top - M.bottom
  const max = Math.max(0, ...data.flatMap((d) => [d.a, d.b]))
  const { top, ticks } = niceScale(max, { integer: true })
  const n = data.length
  const colW = plotW / n
  const x = (i: number) => M.left + colW * (i + 0.5)
  const y = (v: number) => M.top + plotH - (v / top) * plotH
  const path = (pick: (d: LinePoint) => number) => data.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(pick(d)).toFixed(1)}`).join(' ')
  // Une étiquette sur deux quand l'écran est étroit.
  const labelEvery = colW < 44 ? 2 : 1

  const onKey = (e: React.KeyboardEvent, i: number) => {
    const next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null
    if (next === null || next < 0 || next >= n) return
    e.preventDefault()
    ;(e.currentTarget.parentElement?.querySelectorAll('[data-col]')[next] as SVGElement | undefined)?.focus()
  }

  const tip = active !== null ? data[active] : null
  const tipLeft = active !== null ? Math.min(Math.max(x(active), 90), w - 90) : 0

  return (
    <div ref={ref} className="relative">
      <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink" aria-hidden="true">
        <li className="flex items-center gap-2">
          <svg width="28" height="12" aria-hidden="true">
            <line x1="0" y1="6" x2="28" y2="6" className="stroke-action" strokeWidth="2.5" />
            <circle cx="14" cy="6" r="4" className="fill-action" />
          </svg>
          {aName}
        </li>
        <li className="flex items-center gap-2">
          <svg width="28" height="12" aria-hidden="true">
            <line x1="0" y1="6" x2="28" y2="6" className="stroke-success-ink" strokeWidth="2.5" strokeDasharray="5 3" />
            <rect x="10" y="2" width="8" height="8" className="fill-success-ink" />
          </svg>
          {bName}
        </li>
      </ul>
      <svg width={w} height={H} className="block max-w-full" onMouseLeave={() => setActive(null)}>
        {/* Grille et axe vertical */}
        {ticks.map((t) => (
          <g key={t} aria-hidden="true">
            <line x1={M.left} x2={w - M.right} y1={y(t)} y2={y(t)} className={t === 0 ? 'stroke-divider' : 'stroke-line'} strokeWidth="1" />
            <text x={M.left - 8} y={y(t)} textAnchor="end" dominantBaseline="middle" className="fill-muted text-xs tabular-nums">
              {t}
            </text>
          </g>
        ))}
        <text transform={`translate(12 ${M.top + plotH / 2}) rotate(-90)`} textAnchor="middle" className="fill-muted text-xs font-semibold" aria-hidden="true">
          {yTitle}
        </text>
        {/* Axe horizontal */}
        {data.map((d, i) =>
          i % labelEvery === 0 ? (
            <text key={d.key} x={x(i)} y={M.top + plotH + 16} textAnchor="middle" className="fill-muted text-xs tabular-nums" aria-hidden="true">
              {d.label}
            </text>
          ) : null,
        )}
        <text x={M.left + plotW / 2} y={H - 6} textAnchor="middle" className="fill-muted text-xs font-semibold" aria-hidden="true">
          {xTitle}
        </text>
        {/* Bande de la semaine active (survol ou focus clavier) */}
        {active !== null && <rect x={x(active) - colW / 2} y={M.top} width={colW} height={plotH} className="fill-periwinkle-soft stroke-action" strokeWidth="2" aria-hidden="true" />}
        {/* Courbes */}
        <path d={path((d) => d.b)} fill="none" className="stroke-success-ink" strokeWidth="2.5" strokeDasharray="6 4" aria-hidden="true" />
        <path d={path((d) => d.a)} fill="none" className="stroke-action" strokeWidth="2.5" aria-hidden="true" />
        {data.map((d, i) => (
          <g key={d.key} aria-hidden="true">
            <rect x={x(i) - 4.5} y={y(d.b) - 4.5} width="9" height="9" className="fill-success-ink stroke-surface" strokeWidth="1.5" />
            <circle cx={x(i)} cy={y(d.a)} r="5" className="fill-action stroke-surface" strokeWidth="1.5" />
          </g>
        ))}
        {/* Zones d'interaction : une par semaine, au clavier et à la souris */}
        {data.map((d, i) => (
          <rect
            key={d.key}
            data-col
            x={x(i) - colW / 2}
            y={M.top}
            width={colW}
            height={plotH}
            fill="transparent"
            tabIndex={0}
            role="img"
            aria-label={`${d.fullLabel} : ${d.a} ${(d.a > 1 ? aName : aNameOne).toLowerCase()}, ${d.b} ${(d.b > 1 ? bName : bNameOne).toLowerCase()}`}
            className="cursor-pointer outline-offset-[-3px] focus-visible:outline-2 focus-visible:outline-heading"
            onFocus={() => setActive(i)}
            onBlur={() => setActive((a) => (a === i ? null : a))}
            onMouseEnter={() => setActive(i)}
            onKeyDown={(e) => onKey(e, i)}
          />
        ))}
      </svg>
      {tip && (
        <div aria-hidden="true" className="pointer-events-none absolute z-10 w-44 -translate-x-1/2 rounded-field bg-floating px-3 py-2 text-xs text-white shadow-card" style={{ left: tipLeft, top: 34 }}>
          <p className="font-semibold">{tip.fullLabel}</p>
          <p className="mt-1">
            {aName} : <strong>{tip.a}</strong>
          </p>
          <p>
            {bName} : <strong>{tip.b}</strong>
          </p>
        </div>
      )}
    </div>
  )
}
