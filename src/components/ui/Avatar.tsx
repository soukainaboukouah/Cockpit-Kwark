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

/** Sept couleurs douces (fond clair + texte foncé, contraste AA), tirées des tokens `--color-act-*`. */
const TONES = [
  'bg-act-ticket-soft text-act-ticket-ink',
  'bg-act-projet-soft text-act-projet-ink',
  'bg-act-reunion-soft text-act-reunion-ink',
  'bg-act-tache-soft text-act-tache-ink',
  'bg-act-salon-soft text-act-salon-ink',
  'bg-act-avant-vente-soft text-act-avant-vente-ink',
  'bg-act-formation-soft text-act-formation-ink',
]

/** Couleur stable d'une personne : toujours la même pour un même nom, partout dans l'application. */
export function avatarTone(name: string): string {
  let hash = 0
  for (const char of name.trim().toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return TONES[hash % TONES.length]
}

/** Pastille ronde avec les initiales d'une personne (le nom complet est lu par les lecteurs d'écran). */
export function Avatar({ name, size = 28, className }: { name: string; size?: number; className?: string }) {
  return (
    <span
      role="img"
      aria-label={name}
      title={name}
      style={{ width: size, height: size, fontSize: Math.max(10, size * 0.38) }}
      className={cx('inline-flex shrink-0 items-center justify-center rounded-full font-bold', avatarTone(name), className)}
    >
      {initialsOf(name)}
    </span>
  )
}
