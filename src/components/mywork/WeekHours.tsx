import { dayLongLabel, formatHours, weekdayShort } from '../../lib/timesheet'
import { cx } from '../ui'

export interface DayHours {
  /** Date ISO (AAAA-MM-JJ). */
  date: string
  minutes: number
}

/**
 * Mini-histogramme des heures saisies du lundi au vendredi.
 * Les valeurs sont écrites au-dessus de chaque barre (jamais seulement une couleur), et un résumé texte
 * est lu par les lecteurs d'écran.
 */
export function WeekHours({ days, today }: { days: DayHours[]; today: string }) {
  const max = Math.max(8 * 60, ...days.map((d) => d.minutes))
  const summary = days.map((d) => `${dayLongLabel(d.date)} : ${formatHours(d.minutes)} h`).join(', ')
  return (
    <figure>
      <figcaption className="sr-only">Heures saisies par jour cette semaine. {summary}.</figcaption>
      <ul className="flex h-36 items-end gap-2" aria-hidden="true">
        {days.map((d) => (
          <li key={d.date} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
            <span className={cx('text-xs tabular-nums', d.minutes > 0 ? 'font-semibold text-heading' : 'text-muted')}>{d.minutes > 0 ? formatHours(d.minutes) : '–'}</span>
            <span className="flex w-full flex-1 items-end">
              <span
                className={cx('w-full rounded-t-field', d.minutes > 0 ? 'bg-action' : 'bg-divider')}
                style={{ height: d.minutes > 0 ? `${Math.max(6, Math.round((d.minutes / max) * 100))}%` : '2px' }}
              />
            </span>
            <span className={cx('text-xs capitalize', d.date === today ? 'font-bold text-heading' : 'text-muted')}>{weekdayShort(d.date)}</span>
          </li>
        ))}
      </ul>
    </figure>
  )
}
