import { ACTIVITY_CONFIG, isActivityType } from '../../lib/activityTypes'
import { cx } from '../ui'

/** Badge du type d'activité (couleurs de la palette fixe). Sans type connu : rien n'est affiché. */
export function ActivityBadge({ type, className }: { type: string | null | undefined; className?: string }) {
  if (!isActivityType(type)) return null
  const c = ACTIVITY_CONFIG[type]
  return <span className={cx('inline-flex shrink-0 items-center rounded-badge px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap', c.badge, className)}>{c.label}</span>
}
