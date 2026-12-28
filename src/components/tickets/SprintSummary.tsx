import type { ReactNode } from 'react'
import { Badge, Button, Card, cx } from '../ui'
import { plural } from '../../lib/format'
import { sprintRangeText, sprintTimeLeft, type SprintStats } from '../../lib/sprints'
import { formatHours, formatTotal } from '../../lib/timesheet'
import type { Sprint } from '../../types'

/** Barre des story points : fait, en cours, bloqué ; le reste est à faire. Les chiffres sont écrits dessous. */
function PointsBar({ stats }: { stats: SprintStats }) {
  const parts = [
    { label: 'Fait', n: stats.donePoints, color: 'bg-success' },
    { label: 'En cours', n: stats.doingPoints, color: 'bg-periwinkle' },
    { label: 'Bloqué', n: stats.blockedPoints, color: 'bg-warning' },
    { label: 'À faire', n: stats.todoPoints, color: 'bg-divider' },
  ]
  return (
    <>
      <div aria-hidden="true" className="mt-2 flex h-2 overflow-hidden rounded-full bg-divider">
        {stats.points > 0 && parts.map((p) => <span key={p.label} className={p.color} style={{ width: `${(p.n / stats.points) * 100}%` }} />)}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-1 tabular-nums">
            <span aria-hidden="true" className={cx('size-2 rounded-[3px]', p.color)} />
            {p.label} {p.n}
          </li>
        ))}
      </ul>
    </>
  )
}

/** État d'un sprint, en vert : à ne pas confondre avec le statut « En cours » d'un ticket (bleu). */
export function ActiveSprintBadge() {
  return (
    <span data-etat-sprint className="inline-flex">
      <Badge tone="success">En cours</Badge>
    </span>
  )
}

export function SprintStatBox({ label, value, suffix, hint, tone = 'default', children }: { label: string; value: string; suffix?: string; hint?: string; tone?: 'default' | 'warning'; children?: ReactNode }) {
  const warn = tone === 'warning'
  return (
    <div className={cx('min-w-0 rounded-button p-3.5', warn ? 'bg-warning-soft text-warning-ink' : 'bg-page')}>
      <dt className={cx('text-xs', !warn && 'text-muted')}>{label}</dt>
      <dd>
        <span className={cx('text-2xl font-bold tracking-tight tabular-nums', !warn && 'text-heading')}>{value}</span>
        {suffix && <span className="ml-1.5 text-sm font-semibold text-muted tabular-nums">{suffix}</span>}
        {hint && <span className={cx('block text-xs', !warn && 'text-muted')}>{hint}</span>}
        {children}
      </dd>
    </div>
  )
}

/** En-tête du tableau de sprint : nom, dates, objectif, boutons, et quatre chiffres (jamais modifiés par les filtres). */
export function SprintSummary({ sprint, stats, spent, readOnly, onEdit, onComplete }: { sprint: Sprint; stats: SprintStats; spent: number | null; readOnly: boolean; onEdit: () => void; onComplete: () => void }) {
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-80">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="text-xl [overflow-wrap:anywhere]">{sprint.name}</h2>
            <ActiveSprintBadge />
            {sprint.start_date && sprint.end_date && (
              <p className="text-sm text-muted">
                {sprintRangeText(sprint.start_date, sprint.end_date)} · {sprintTimeLeft(sprint.start_date, sprint.end_date)}
              </p>
            )}
          </div>
          {sprint.goal && (
            <p className="mt-1.5 whitespace-pre-wrap [overflow-wrap:anywhere]">
              <strong className="text-heading">Objectif :</strong> {sprint.goal}
            </p>
          )}
        </div>
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={onEdit}>
              Modifier le sprint
            </Button>
            <Button onClick={onComplete}>Terminer le sprint</Button>
          </div>
        )}
      </div>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SprintStatBox label="Story points terminés" value={String(stats.donePoints)} suffix={`/ ${stats.points}`}>
          <PointsBar stats={stats} />
        </SprintStatBox>
        <SprintStatBox label="Tickets terminés" value={`${stats.done} sur ${stats.tickets}`} hint={stats.unestimated > 0 ? `${plural(stats.unestimated, 'ticket')} sans estimation` : undefined} />
        <SprintStatBox label="Temps passé" value={spent === null ? '…' : `${formatHours(spent)} h`} hint={stats.plannedMinutes > 0 ? `sur ${formatTotal(stats.plannedMinutes)} prévues` : 'aucun temps prévu'} />
        <SprintStatBox label="Bloqué" value={plural(stats.blocked, 'ticket')} tone={stats.blocked > 0 ? 'warning' : 'default'} />
      </dl>
    </Card>
  )
}
