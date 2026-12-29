import { cx } from './cx'

/** Logo rond : dégradé menthe → periwinkle avec un « k » navy. */
export function BrandLogo({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: size * 0.5 }}
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-mint to-periwinkle font-extrabold text-heading',
        className,
      )}
    >
      k
    </span>
  )
}
