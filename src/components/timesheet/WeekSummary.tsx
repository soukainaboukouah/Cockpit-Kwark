import { GROUP_LABELS, type ActivityGroup } from '../../lib/activityTypes'
import { useAuth } from '../../auth/AuthProvider'
import { WEEKLY_TARGET_MINUTES } from '../../lib/mywork'
import { formatTotal } from '../../lib/timesheet'
import { Card, cx } from '../ui'

const GROUPS: ActivityGroup[] = ['projets', 'reunions', 'autres']
/** Couleur des barres de répartition (jamais seule : la valeur est écrite à côté). */
const GROUP_BAR: Record<ActivityGroup, string> = { projets: 'bg-act-projet', reunions: 'bg-act-reunion', autres: 'bg-act-admin' }

/** Les trois cartes au-dessus de la grille : total sur l’objectif de la semaine, répartition (filtre la grille) et facturable. */
export function WeekSummary({
  total,
  byGroup,
  billable,
  group,
  onGroup,
}: {
  total: number
  byGroup: Record<ActivityGroup, number>
  billable: number
  group: ActivityGroup | null
  onGroup: (g: ActivityGroup | null) => void
}) {
  const { profile } = useAuth()
  const target = profile?.weekly_target_minutes ?? WEEKLY_TARGET_MINUTES
  const percent = Math.min(100, Math.round((total / target) * 100))
  const remaining = target - total
  const max = Math.max(1, ...GROUPS.map((g) => byGroup[g]))
  const notBillable = Math.max(0, total - billable)
  const billablePercent = total > 0 ? Math.round((billable / total) * 100) : 0

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3" aria-label="Synthèse de la semaine" role="region">
      <Card>
        <p className="text-sm font-semibold text-heading">Heures de la semaine</p>
        <p className="mt-1 text-2xl font-bold tracking-tight text-heading tabular-nums">
          {formatTotal(total)} <span className="text-base font-semibold text-muted">sur {formatTotal(target)}</span>
        </p>
        <div
          role="progressbar"
          aria-label="Heures saisies sur l’objectif de la semaine"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={`${formatTotal(total)} sur ${formatTotal(target)}, ${percent} %`}
          className="mt-3 h-2.5 overflow-hidden rounded-badge bg-neutral-soft"
        >
          <div className="h-full rounded-badge bg-action" style={{ width: `${percent}%` }} />
        </div>
        <p className="mt-2 text-sm text-muted">{remaining > 0 ? `Il reste ${formatTotal(remaining)} pour atteindre l’objectif.` : remaining === 0 ? 'Objectif atteint.' : `Objectif dépassé de ${formatTotal(-remaining)}.`}</p>
      </Card>

      <Card>
        <p className="text-sm font-semibold text-heading">Répartition de la semaine</p>
        <ul className="mt-2 space-y-1.5">
          {GROUPS.map((g) => {
            const active = group === g
            return (
              <li key={g}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => onGroup(active ? null : g)}
                  className={cx('block w-full rounded-field px-2 py-1.5 text-left hover:bg-page focus-visible:bg-page', active && 'bg-page ring-2 ring-action')}
                >
                  <span className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-semibold text-heading">{GROUP_LABELS[g]}</span>
                    <span className="tabular-nums">{formatTotal(byGroup[g])}</span>
                  </span>
                  <span className="mt-1 block h-2 overflow-hidden rounded-badge bg-neutral-soft" aria-hidden="true">
                    <span className={cx('block h-full rounded-badge', GROUP_BAR[g])} style={{ width: `${Math.round((byGroup[g] / max) * 100)}%` }} />
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        <p className="mt-2 text-xs text-muted">{group ? 'Filtre actif : cliquez à nouveau pour tout afficher.' : 'Cliquez sur une catégorie pour filtrer la grille.'}</p>
      </Card>

      <Card>
        <p className="text-sm font-semibold text-heading">Facturable</p>
        <p className="mt-1 text-2xl font-bold tracking-tight text-heading tabular-nums">
          {formatTotal(billable)} <span className="text-base font-semibold text-muted">facturables</span>
        </p>
        <div
          role="progressbar"
          aria-label="Part des heures facturables"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={billablePercent}
          aria-valuetext={`${formatTotal(billable)} facturables, ${formatTotal(notBillable)} non facturables`}
          className="mt-3 h-2.5 overflow-hidden rounded-badge bg-neutral-soft"
        >
          <div className="h-full rounded-badge bg-success-ink" style={{ width: `${billablePercent}%` }} />
        </div>
        <p className="mt-2 text-sm text-muted">
          {formatTotal(notBillable)} non facturables · {billablePercent} % facturable
        </p>
      </Card>
    </div>
  )
}
