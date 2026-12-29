import type { HTMLAttributes } from 'react'
import { cx } from './cx'

const paddings = { none: '', md: 'p-5', lg: 'p-6 sm:p-8' }

/** Carte blanche : bordure #E1E7F1, rayon 20px, ombre bleutée. */
export function Card({
  padding = 'md',
  className,
  ...props
}: HTMLAttributes<HTMLDivElement> & { padding?: keyof typeof paddings }) {
  return <div {...props} className={cx('relative rounded-card border border-line bg-surface shadow-card', paddings[padding], className)} />
}
