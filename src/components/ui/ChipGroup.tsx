import { useId } from 'react'
import { cx } from './cx'

export interface ChipOption {
  value: string
  label: string
  /** Nom lu par les lecteurs d'écran quand le libellé seul ne suffit pas (« ? » → « À estimer »). */
  ariaLabel?: string
  /** Couleurs du choix sélectionné (tokens), ex. « bg-danger-soft text-danger-ink border-danger-ink ». */
  selectedClass?: string
}

/**
 * Choix unique en étiquettes, toutes visibles d'un coup d'œil (type d'un ticket, story points).
 * Ce sont des boutons (et non des boutons radio) : la valeur est enregistrée au clic, donc parcourir
 * les choix au clavier (Tab) ne doit rien modifier ; Entrée ou Espace valide.
 */
export function ChipGroup({
  label,
  options,
  value,
  onChange,
  disabled = false,
  hint,
  square = false,
}: {
  label: string
  options: ChipOption[]
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  hint?: string
  /** Étiquettes courtes de largeur égale (chiffres). */
  square?: boolean
}) {
  const id = useId()
  return (
    <div role="group" aria-labelledby={id} aria-describedby={hint ? `${id}-help` : undefined}>
      <p id={id} className="text-sm font-semibold text-heading">
        {label}
      </p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = o.value === value
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              aria-label={o.ariaLabel}
              // « aria-disabled » plutôt que « disabled » : le focus reste sur l'étiquette pendant l'enregistrement.
              aria-disabled={disabled || undefined}
              onClick={() => !disabled && !on && onChange(o.value)}
              className={cx(
                'inline-flex min-h-8 items-center justify-center rounded-field border text-sm font-semibold transition-colors aria-disabled:cursor-not-allowed',
                square ? 'min-w-8 px-1.5 tabular-nums' : 'px-2.5',
                on ? (o.selectedClass ?? 'border-action bg-periwinkle-soft text-heading') : 'border-line bg-surface text-ink hover:border-field hover:bg-page',
                on && 'ring-1 ring-current',
              )}
            >
              {o.label}
            </button>
          )
        })}
      </div>
      {hint && (
        <p id={`${id}-help`} className="mt-1.5 text-xs text-muted">
          {hint}
        </p>
      )}
    </div>
  )
}
