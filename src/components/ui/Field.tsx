import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { cx } from './cx'

interface FieldProps {
  label: string
  /** Masque le libellé à l'écran (il reste lu par les lecteurs d'écran), ex. pour une barre de filtres. */
  hideLabel?: boolean
  hint?: ReactNode
  error?: string | null
}

const control =
  'block w-full rounded-field border bg-white px-3 py-2.5 text-sm text-ink placeholder:text-placeholder ' +
  'transition-colors hover:border-muted focus:border-periwinkle-pressed disabled:bg-page disabled:text-muted'

function borderFor(error?: string | null) {
  return error ? 'border-danger' : 'border-field'
}

function Wrapper({
  label,
  hideLabel,
  hint,
  error,
  controlId,
  className,
  children,
}: FieldProps & { controlId: string; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={controlId} className={cx('block text-sm font-semibold text-ink', hideLabel && 'sr-only')}>
        {label}
      </label>
      <div className={hideLabel ? undefined : 'mt-1.5'}>{children}</div>
      {(error || hint) && (
        <p id={`${controlId}-help`} className={cx('mt-1.5 text-xs', error ? 'font-medium text-danger-ink' : 'text-muted')}>
          {error ?? hint}
        </p>
      )}
    </div>
  )
}

/** Champ texte avec libellé, aide et message d'erreur. `className` s'applique au bloc complet. */
export function Input({ label, hideLabel, hint, error, id, className, ...props }: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const autoId = useId()
  const inputId = id ?? autoId
  return (
    <Wrapper label={label} hideLabel={hideLabel} hint={hint} error={error} controlId={inputId} className={className}>
      <input
        id={inputId}
        {...props}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${inputId}-help` : undefined}
        className={cx(control, borderFor(error))}
      />
    </Wrapper>
  )
}

export function Textarea({ label, hideLabel, hint, error, id, className, rows = 4, ...props }: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const autoId = useId()
  const areaId = id ?? autoId
  return (
    <Wrapper label={label} hideLabel={hideLabel} hint={hint} error={error} controlId={areaId} className={className}>
      <textarea
        id={areaId}
        rows={rows}
        {...props}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${areaId}-help` : undefined}
        className={cx(control, 'resize-y', borderFor(error))}
      />
    </Wrapper>
  )
}

export function SelectField({
  label,
  hideLabel,
  hint,
  error,
  id,
  className,
  children,
  ...props
}: FieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const autoId = useId()
  const selectId = id ?? autoId
  return (
    <Wrapper label={label} hideLabel={hideLabel} hint={hint} error={error} controlId={selectId} className={className}>
      <select
        id={selectId}
        {...props}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${selectId}-help` : undefined}
        className={cx(control, borderFor(error))}
      >
        {children}
      </select>
    </Wrapper>
  )
}
