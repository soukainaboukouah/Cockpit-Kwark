import { useRef, type KeyboardEvent } from 'react'
import { cx } from './cx'

export interface TabItem<T extends string> {
  id: T
  label: string
  count?: number
}

/** Onglets accessibles : flèches gauche/droite pour naviguer, rôle « tablist ». */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
  idPrefix = 'tab',
  controls = true,
}: {
  tabs: TabItem<T>[]
  value: T
  onChange: (id: T) => void
  label: string
  /** Préfixe des identifiants : le panneau associé porte id="{idPrefix}-panel-{id}". */
  idPrefix?: string
  /** Relier l'onglet actif à son panneau (aria-controls). À désactiver si la page n'a pas de panneau (démo). */
  controls?: boolean
}) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})

  const onKeyDown = (e: KeyboardEvent, index: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const next = tabs[(index + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]
    onChange(next.id)
    refs.current[next.id]?.focus()
  }

  return (
    <div role="tablist" aria-label={label} className="inline-flex rounded-button bg-neutral-soft p-1">
      {tabs.map((t, i) => {
        const selected = t.id === value
        return (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[t.id] = el
            }}
            role="tab"
            type="button"
            id={`${idPrefix}-${t.id}`}
            aria-selected={selected}
            aria-controls={selected && controls ? `${idPrefix}-panel-${t.id}` : undefined}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cx(
              'rounded-field px-4 py-1.5 text-sm font-semibold transition-colors',
              selected ? 'bg-surface text-heading shadow-card' : 'text-muted hover:text-ink',
            )}
          >
            {t.label}
            {t.count !== undefined && <span className="ml-2 text-xs font-medium text-muted">{t.count}</span>}
          </button>
        )
      })}
    </div>
  )
}
