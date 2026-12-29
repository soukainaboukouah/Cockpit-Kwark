import { ChevronDown } from 'lucide-react'
import { useId } from 'react'
import { cx } from './cx'
import { borderFor, Wrapper } from './Field'
import { Menu, type MenuEntry, type MenuTriggerProps } from './Menu'
import { useRestoreFocus } from './useRestoreFocus'

export interface SelectOption {
  value: string
  label: string
  /** Pastille de couleur devant le choix (statuts, priorités), ex. « bg-danger ». Jamais seule : le libellé reste écrit. */
  dotClass?: string
  disabled?: boolean
}

/**
 * Liste de choix du design system (remplace le menu natif du navigateur) : bouton au style des champs,
 * liste en `Menu` (flèches, première lettre, Échap, focus rendu au bouton), pastilles de couleur facultatives.
 * `compact` = hauteur 36 px pour les barres de filtres.
 */
export function Select({
  label,
  hideLabel,
  hint,
  error,
  value,
  onChange,
  options,
  placeholder = 'Choisir…',
  disabled = false,
  compact = false,
  id,
  className,
}: {
  label: string
  hideLabel?: boolean
  hint?: string
  error?: string | null
  value: string
  onChange: (value: string) => void
  options: SelectOption[]
  placeholder?: string
  disabled?: boolean
  compact?: boolean
  id?: string
  className?: string
}) {
  const autoId = useId()
  const controlId = id ?? autoId
  const current = options.find((o) => o.value === value)
  const items: MenuEntry[] = options.map((o) => ({
    label: o.label,
    icon: o.dotClass ? <span className={cx('size-2.5 rounded-full', o.dotClass)} /> : undefined,
    checked: o.value === value,
    disabled: o.disabled,
    onSelect: () => onChange(o.value),
  }))

  return (
    <Wrapper label={label} hideLabel={hideLabel} hint={hint} error={error} controlId={controlId} className={className}>
      <Menu
        label={label}
        items={items}
        align="start"
        matchWidth
        trigger={(props, open) => (
          <SelectTrigger
            menu={props}
            open={open}
            id={controlId}
            disabled={disabled}
            compact={compact}
            error={error}
            hint={hint}
            current={current}
            placeholder={placeholder}
          />
        )}
      />
    </Wrapper>
  )
}

function SelectTrigger({
  menu,
  open,
  id,
  disabled,
  compact,
  error,
  hint,
  current,
  placeholder,
}: {
  menu: MenuTriggerProps
  open: boolean
  id: string
  disabled: boolean
  compact: boolean
  error?: string | null
  hint?: string
  current?: SelectOption
  placeholder: string
}) {
  useRestoreFocus(menu.ref, disabled)
  return (
    <button
      {...menu}
      id={id}
      type="button"
      disabled={disabled}
      aria-invalid={error ? true : undefined}
      aria-describedby={error || hint ? `${id}-help` : undefined}
      className={cx(
        'flex w-full items-center justify-between gap-2 rounded-field border bg-surface text-left text-sm text-ink transition-colors',
        'hover:border-muted focus:border-periwinkle-pressed disabled:bg-page disabled:text-muted',
        compact ? 'min-h-9 px-3 py-1.5' : 'px-3 py-2.5',
        borderFor(error),
        open && 'border-periwinkle-pressed',
      )}
    >
      <span className={cx('flex min-w-0 items-center gap-2', !current && 'text-placeholder')}>
        {current?.dotClass && <span aria-hidden="true" className={cx('size-2.5 shrink-0 rounded-full', current.dotClass)} />}
        <span className="min-w-0 break-words">{current ? current.label : placeholder}</span>
      </span>
      <ChevronDown className={cx('size-4 shrink-0 text-muted transition-transform', open && 'rotate-180')} aria-hidden="true" />
    </button>
  )
}
