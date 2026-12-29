import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { ACTIVITY_CONFIG, activityLabel, isActivityType } from '../../lib/activityTypes'
import { WEEKLY_TARGET_MINUTES } from '../../lib/mywork'
import {
  dailyTargetMinutes,
  DAY_STATUS_LABEL,
  dayLongLabel,
  dayStatus,
  formatTotal,
  isoWeekNumber,
  monthWeeks,
  parseISODate,
  startOfMonth,
  sumMinutes,
  toISODate,
  totalsByDate,
  weekdaysInMonth,
  type DayStatus,
} from '../../lib/timesheet'
import { Alert, Button, Card, cx, Loader } from '../ui'
import { statusOf, WEEK_STATUS } from '../../lib/timesheetWeeks'
import type { TimesheetData } from './useTimesheetData'
import { timesheetLink } from './useTimesheetPeriod'

const WEEKDAYS = [
  { short: 'Lun.', long: 'Lundi' },
  { short: 'Mar.', long: 'Mardi' },
  { short: 'Mer.', long: 'Mercredi' },
  { short: 'Jeu.', long: 'Jeudi' },
  { short: 'Ven.', long: 'Vendredi' },
  { short: 'Sam.', long: 'Samedi' },
  { short: 'Dim.', long: 'Dimanche' },
]

/** Couleur d'une journée : toujours accompagnée d'un libellé écrit (Complet, Partiel, Vide), jamais la couleur seule. */
const STATUS_TONE: Record<DayStatus | 'vide-passe', { cell: string; chip: string }> = {
  complet: { cell: 'bg-success-soft/50', chip: 'bg-success-soft text-success-ink' },
  partiel: { cell: 'bg-warning-soft/60', chip: 'bg-warning-soft text-warning-ink' },
  vide: { cell: '', chip: 'bg-neutral-soft text-muted' },
  'vide-passe': { cell: 'bg-danger-soft/40', chip: 'bg-danger-soft text-danger-ink' },
  weekend: { cell: 'bg-page/60', chip: 'bg-neutral-soft text-muted' },
}

/** Vue Mois : calendrier avec le total de chaque jour, total du mois et répartition par type d'activité. */
export function MonthView({ date, data }: { date: Date; data: TimesheetData }) {
  const { profile } = useAuth()
  const { entries, loading, error, load, weekOf } = data
  const target = dailyTargetMinutes(profile?.weekly_target_minutes ?? WEEKLY_TARGET_MINUTES)
  const weeks = useMemo(() => monthWeeks(date), [date])
  const month = date.getMonth()
  const todayIso = toISODate(new Date())
  const perDay = useMemo(() => totalsByDate(entries), [entries])

  const monthEntries = useMemo(() => entries.filter((e) => {
    const d = e.work_date
    return d >= toISODate(startOfMonth(date)) && d <= toISODate(new Date(date.getFullYear(), month + 1, 0))
  }), [entries, date, month])
  const monthTotal = sumMinutes(monthEntries)
  const monthTarget = weekdaysInMonth(date) * target
  const percent = Math.min(100, Math.round((monthTotal / Math.max(1, monthTarget)) * 100))
  const completeDays = useMemo(() => {
    let n = 0
    for (const [d, minutes] of perDay) {
      const day = parseISODate(d)
      if (day.getMonth() === month && dayStatus(minutes, target, d) === 'complet') n++
    }
    return n
  }, [perDay, month, target])

  const byType = useMemo(() => {
    const acc = new Map<string, number>()
    for (const e of monthEntries) {
      const key = isActivityType(e.activity_type) ? e.activity_type : 'inconnu'
      acc.set(key, (acc.get(key) ?? 0) + e.duration_minutes)
    }
    return [...acc.entries()].sort((a, b) => b[1] - a[1])
  }, [monthEntries])
  const maxType = Math.max(1, ...byType.map(([, m]) => m))

  if (loading) return <Loader label="Chargement du mois…" />
  if (error) {
    return (
      <div className="space-y-3">
        <Alert tone="error">{error}</Alert>
        <Button variant="secondary" onClick={() => void load()}>
          Réessayer
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <p className="text-sm font-semibold text-heading">Total du mois</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-heading tabular-nums">
            {formatTotal(monthTotal)} <span className="text-base font-semibold text-muted">sur {formatTotal(monthTarget)}</span>
          </p>
          <div
            role="progressbar"
            aria-label="Heures saisies sur l’objectif du mois"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-valuetext={`${formatTotal(monthTotal)} sur ${formatTotal(monthTarget)}, ${percent} %`}
            className="mt-3 h-2.5 overflow-hidden rounded-badge bg-neutral-soft"
          >
            <div className="h-full rounded-badge bg-action" style={{ width: `${percent}%` }} />
          </div>
          <p className="mt-2 text-sm text-muted">
            {completeDays} {completeDays > 1 ? 'jours complets' : 'jour complet'} sur {weekdaysInMonth(date)} jours ouvrés.
          </p>
        </Card>

        <Card className="lg:col-span-2">
          <p className="text-sm font-semibold text-heading">Répartition par type d’activité</p>
          {byType.length === 0 ? (
            <p className="mt-2 text-sm text-muted">Aucune heure saisie ce mois-ci.</p>
          ) : (
            <ul className="mt-2 grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
              {byType.map(([type, minutes]) => {
                const known = isActivityType(type) ? ACTIVITY_CONFIG[type] : null
                return (
                  <li key={type}>
                    <span className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="flex min-w-0 items-center gap-2 font-semibold text-heading">
                        <span aria-hidden="true" className={cx('size-2.5 shrink-0 rounded-sm', known ? known.dot : 'bg-muted')} />
                        <span className="truncate">{known ? known.label : activityLabel(null)}</span>
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {formatTotal(minutes)} <span className="text-muted">· {Math.round((minutes / Math.max(1, monthTotal)) * 100)} %</span>
                      </span>
                    </span>
                    <span className="mt-1 block h-2 overflow-hidden rounded-badge bg-neutral-soft" aria-hidden="true">
                      <span className={cx('block h-full rounded-badge', known ? known.dot : 'bg-muted')} style={{ width: `${Math.round((minutes / maxType) * 100)}%` }} />
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      </div>

      <Card padding="none" className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] table-fixed border-collapse text-sm">
            <caption className="sr-only">Calendrier du mois : total des heures de chaque jour, avec son état (complet, partiel ou vide)</caption>
            <thead>
              <tr className="border-b border-line bg-page">
                <th scope="col" className="w-14 px-2 py-2 text-center text-xs font-semibold tracking-wide text-muted uppercase">
                  Sem.
                </th>
                {WEEKDAYS.map((d) => (
                  <th key={d.long} scope="col" className="px-1 py-2 text-center text-xs font-semibold tracking-wide text-muted uppercase">
                    <span aria-hidden="true">{d.short}</span>
                    <span className="sr-only">{d.long}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeks.map((week) => {
                const monday = week[0]
                const weekNo = isoWeekNumber(monday)
                const weekStatus = statusOf(weekOf(toISODate(monday)))
                return (
                  <tr key={toISODate(monday)} className="border-b border-line last:border-b-0">
                    <th scope="row" className="px-2 py-2 text-center align-middle font-normal">
                      <Link
                        to={timesheetLink('semaine', toISODate(monday))}
                        className="inline-block rounded-field px-2 py-1 text-xs font-semibold text-periwinkle-pressed underline-offset-2 hover:underline"
                      >
                        S{weekNo}
                        <span className="sr-only"> : ouvrir la semaine {weekNo}</span>
                      </Link>
                      {weekStatus !== 'brouillon' && <span className="mt-0.5 block text-[11px] leading-tight text-ink">{WEEK_STATUS[weekStatus].label}</span>}
                    </th>
                    {week.map((d) => {
                      const iso = toISODate(d)
                      const minutes = perDay.get(iso) ?? 0
                      const inMonth = d.getMonth() === month
                      const status = dayStatus(minutes, target, iso)
                      const tone = status === 'vide' && iso < todayIso ? 'vide-passe' : status
                      return (
                        <td key={iso} className={cx('h-24 border-l border-line p-0 align-top', inMonth ? STATUS_TONE[tone].cell : 'bg-page/40')}>
                          <Link
                            to={timesheetLink('jour', iso)}
                            className={cx(
                              'flex h-full min-h-24 flex-col gap-1 p-1.5 hover:bg-periwinkle-soft/60 focus-visible:bg-periwinkle-soft/60',
                              !inMonth && 'opacity-70',
                            )}
                          >
                            <span className="sr-only">{dayLongLabel(iso)} : </span>
                            <span
                              className={cx(
                                'inline-flex size-7 items-center justify-center self-start rounded-full text-sm font-semibold tabular-nums',
                                iso === todayIso ? 'bg-action text-white' : inMonth ? 'text-heading' : 'text-muted',
                              )}
                            >
                              {d.getDate()}
                            </span>
                            <span className={cx('text-sm font-bold tabular-nums', minutes > 0 ? 'text-heading' : 'text-muted')}>{minutes > 0 ? formatTotal(minutes) : '–'}</span>
                            {inMonth && (
                              <span className={cx('self-start rounded-badge px-1.5 py-0.5 text-[11px] leading-tight font-semibold', STATUS_TONE[tone].chip)}>{DAY_STATUS_LABEL[status]}</span>
                            )}
                          </Link>
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="text-xs text-muted">
        Complet : objectif du jour atteint ({formatTotal(target)}) · Partiel : des heures, sous l’objectif · Vide : aucune heure · Week-end : pas d’objectif. Cliquez sur un jour pour le détailler, sur S + numéro pour voir la semaine.
      </p>
    </div>
  )
}
