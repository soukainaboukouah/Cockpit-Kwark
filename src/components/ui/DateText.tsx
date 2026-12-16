import { formatDay, formatDayTime, formatFull } from '../../lib/format'

/** Date au format de l'application (« 16 déc. ») ; l'heure et la date complète s'affichent au survol. */
export function DateText({ value, withTime = false, className }: { value: string; withTime?: boolean; className?: string }) {
  return (
    <time dateTime={value} title={formatFull(value)} className={className}>
      {withTime ? formatDayTime(value) : formatDay(value)}
    </time>
  )
}
