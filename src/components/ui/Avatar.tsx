import { cx } from './cx'

export function initialsOf(name: string) {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('')
  return letters || '?'
}

/** Pastille ronde avec les initiales d'une personne (le nom complet est lu par les lecteurs d'écran). */
export function Avatar({ name, size = 28, className }: { name: string; size?: number; className?: string }) {
  return (
    <span
      role="img"
      aria-label={name}
      title={name}
      style={{ width: size, height: size, fontSize: Math.max(10, size * 0.38) }}
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-periwinkle-soft font-bold text-periwinkle-pressed',
        className,
      )}
    >
      {initialsOf(name)}
    </span>
  )
}
