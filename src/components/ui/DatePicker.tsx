import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { formatDay } from '../../lib/format'
import { Button } from './Button'
import { cx } from './cx'
import { borderFor, Wrapper } from './Field'
import { Popover } from './Popover'
import { useRestoreFocus } from './useRestoreFocus'

const pad = (n: number) => String(n).padStart(2, '0')
const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const fromIso = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const addDays = (iso: string, n: number) => {
  const d = fromIso(iso)
  d.setDate(d.getDate() + n)
  return toIso(d)
}
const addMonths = (iso: string, n: number) => {
  const d = fromIso(iso)
  const day = d.getDate()
  d.setDate(1)
  d.setMonth(d.getMonth() + n)
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))
  return toIso(d)
}

const monthFmt = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' })
const longFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const WEEKDAYS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.']

/** Les 6 semaines affichées pour le mois de `iso` (la semaine commence le lundi). */
function monthCells(iso: string): string[] {
  const first = fromIso(iso)
  first.setDate(1)
  const offset = (first.getDay() + 6) % 7
  const start = toIso(new Date(first.getFullYear(), first.getMonth(), 1 - offset))
  return Array.from({ length: 42 }, (_, i) => addDays(start, i))
}

/** Le calendrier lui-même : flèches = jour / semaine, Début / Fin = début / fin de semaine, Page haut / bas = mois. */
function Calendar({
  value,
  min,
  max,
  clearable,
  onPick,
  onClear,
}: {
  value: string
  min?: string
  max?: string
  clearable: boolean
  onPick: (iso: string) => void
  onClear: () => void
}) {
  const today = toIso(new Date())
  const [focused, setFocused] = useState(value || today)
  const gridRef = useRef<HTMLTableElement>(null)
  const cells = useMemo(() => monthCells(focused), [focused])
  const month = fromIso(focused).getMonth()
  const weeks = Array.from({ length: 6 }, (_, w) => cells.slice(w * 7, w * 7 + 7))
  const disabled = (iso: string) => (min !== undefined && iso < min) || (max !== undefined && iso > max)

  // Le focus suit la date « active » (tabindex itinérant) quand on navigue au clavier ou qu'on change de mois.
  const moved = useRef(false)
  useEffect(() => {
    if (!moved.current) return
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${focused}"]`)?.focus()
  }, [focused])
  useEffect(() => {
    // À l'ouverture : le focus va sur la date choisie (ou aujourd'hui), après celui que le panneau pose lui-même.
    const t = window.setTimeout(() => gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${focused}"]`)?.focus(), 0)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const move = (iso: string) => {
    moved.current = true
    setFocused(iso)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    const map: Record<string, string> = {
      ArrowLeft: addDays(focused, -1),
      ArrowRight: addDays(focused, 1),
      ArrowUp: addDays(focused, -7),
      ArrowDown: addDays(focused, 7),
      Home: addDays(focused, -((fromIso(focused).getDay() + 6) % 7)),
      End: addDays(focused, 6 - ((fromIso(focused).getDay() + 6) % 7)),
      PageUp: addMonths(focused, -1),
      PageDown: addMonths(focused, 1),
    }
    if (map[e.key]) {
      e.preventDefault()
      move(map[e.key])
    }
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={() => move(addMonths(focused, -1))}
          aria-label="Mois précédent"
          className="inline-flex size-8 items-center justify-center rounded-field text-ink hover:bg-periwinkle-soft"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </button>
        <p className="text-sm font-bold text-heading capitalize" aria-live="polite">
          {monthFmt.format(fromIso(focused))}
        </p>
        <button
          type="button"
          onClick={() => move(addMonths(focused, 1))}
          aria-label="Mois suivant"
          className="inline-flex size-8 items-center justify-center rounded-field text-ink hover:bg-periwinkle-soft"
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      </div>
      <table ref={gridRef} role="grid" aria-label={monthFmt.format(fromIso(focused))} onKeyDown={onKeyDown} className="w-full table-fixed border-separate border-spacing-0.5">
        <thead>
          <tr>
            {WEEKDAYS.map((d) => (
              <th key={d} scope="col" className="pb-1 text-center text-xs font-semibold text-muted">
                {d}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((iso) => {
                const selected = iso === value
                const outside = fromIso(iso).getMonth() !== month
                return (
                  <td key={iso} className="p-0 text-center">
                    <button
                      type="button"
                      data-date={iso}
                      tabIndex={iso === focused ? 0 : -1}
                      disabled={disabled(iso)}
                      aria-label={longFmt.format(fromIso(iso))}
                      aria-pressed={selected}
                      aria-current={iso === today ? 'date' : undefined}
                      onClick={() => onPick(iso)}
                      className={cx(
                        'inline-flex size-9 items-center justify-center rounded-field text-sm tabular-nums',
                        selected ? 'bg-action font-bold text-white' : outside ? 'text-muted hover:bg-periwinkle-soft' : 'font-medium text-ink hover:bg-periwinkle-soft',
                        iso === today && !selected && 'ring-1 ring-inset ring-periwinkle-pressed',
                        'disabled:cursor-not-allowed disabled:opacity-40',
                      )}
                    >
                      {fromIso(iso).getDate()}
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 flex items-center justify-between border-t border-line pt-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => onPick(today)} disabled={disabled(today)}>
          Aujourd’hui
        </Button>
        {clearable && value && (
          <Button type="button" variant="ghost" size="sm" onClick={onClear}>
            Effacer
          </Button>
        )}
      </div>
    </div>
  )
}

/**
 * Champ date du design system (remplace le champ natif du navigateur) : bouton « 16 déc. 2026 » qui ouvre un calendrier.
 * `inline` : le calendrier s'ouvre sous le champ au lieu d'un panneau flottant (à utiliser dans un autre panneau).
 * La valeur est une date « AAAA-MM-JJ » (chaîne vide = aucune).
 */
export function DatePicker({
  label,
  hideLabel,
  hint,
  error,
  value,
  onChange,
  clearable = false,
  disabled = false,
  inline = false,
  compact = false,
  min,
  max,
  placeholder = 'Choisir une date',
  id,
  className,
}: {
  label: string
  hideLabel?: boolean
  hint?: string
  error?: string | null
  value: string
  onChange: (value: string) => void
  clearable?: boolean
  disabled?: boolean
  inline?: boolean
  /** Version discrète pour une ligne de tableau : sans cadre, 32 px de haut. */
  compact?: boolean
  min?: string
  max?: string
  placeholder?: string
  id?: string
  className?: string
}) {
  const autoId = useId()
  const controlId = id ?? autoId
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  useRestoreFocus(triggerRef, disabled)

  const pick = (iso: string) => {
    setOpen(false)
    onChange(iso)
    if (inline) triggerRef.current?.focus()
  }
  const calendar = (
    <Calendar
      key={open ? 'open' : 'closed'}
      value={value}
      min={min}
      max={max}
      clearable={clearable}
      onPick={pick}
      onClear={() => pick('')}
    />
  )

  return (
    <Wrapper label={label} hideLabel={hideLabel} hint={hint} error={error} controlId={controlId} className={className}>
      <button
        ref={triggerRef}
        id={controlId}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${controlId}-help` : undefined}
        onClick={() => setOpen((o) => !o)}
        className={cx(
          'flex w-full items-center justify-between gap-2 rounded-field border text-left text-sm transition-colors',
          compact
            ? 'min-h-8 border-transparent bg-transparent px-2 py-1 text-inherit hover:border-line hover:bg-surface disabled:text-muted'
            : 'bg-surface px-3 py-2.5 text-ink hover:border-muted focus:border-periwinkle-pressed disabled:bg-page disabled:text-muted',
          !compact && borderFor(error),
          open && 'border-periwinkle-pressed',
        )}
      >
        <span className={cx('min-w-0 truncate', !value && 'text-placeholder')}>{value ? formatDay(value) : placeholder}</span>
        {!compact && <CalendarDays className="size-4 shrink-0 text-muted" aria-hidden="true" />}
      </button>
      {inline ? (
        open && (
          <div
            role="dialog"
            aria-label={`Calendrier : ${label}`}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                setOpen(false)
                triggerRef.current?.focus()
              }
            }}
            className="mt-2 rounded-xl border border-line bg-surface p-3"
          >
            {calendar}
          </div>
        )
      ) : (
        <Popover open={open} onClose={() => setOpen(false)} anchorRef={triggerRef} label={`Calendrier : ${label}`} className="w-80 p-3">
          {calendar}
        </Popover>
      )}
    </Wrapper>
  )
}
