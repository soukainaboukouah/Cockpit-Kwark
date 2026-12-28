import { useId, type InputHTMLAttributes, type ReactNode } from 'react'
import { cx } from './cx'

/** Case à cocher avec libellé cliquable (le libellé peut contenir un lien) et message d'erreur. */
export function Checkbox({
  label,
  error,
  id,
  className,
  ...props
}: { label: ReactNode; error?: string | null } & Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const autoId = useId()
  const boxId = id ?? autoId
  return (
    <div className={className}>
      <div className="flex items-start gap-3">
        <input
          id={boxId}
          type="checkbox"
          {...props}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${boxId}-error` : undefined}
          className={cx(
            'mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded-[6px] border bg-surface accent-action',
            error ? 'border-danger' : 'border-field',
          )}
        />
        <label htmlFor={boxId} className="cursor-pointer text-sm leading-snug text-ink">
          {label}
        </label>
      </div>
      {error && (
        <p id={`${boxId}-error`} role="alert" className="mt-1.5 text-sm font-medium text-danger-ink">
          {error}
        </p>
      )}
    </div>
  )
}
