import { Link } from 'react-router-dom'
import { Card, IssueTypeBadge, PointsBadge, cx } from '../ui'
import { plural } from '../../lib/format'
import { childProgress } from '../../lib/issueTypes'
import type { Ticket, TicketStatus } from '../../types'
import { InlineCreate } from './InlineCreate'
import { ProgressBar } from './ProgressBar'
import { StatusMenu } from './StatusMenu'

/**
 * Enfants d'un ticket : les sous-tâches d'une Story, d'une Tâche ou d'un Bug, ou les tickets d'une Epic.
 * Avancement en tête, statut modifiable sur place, création rapide en bas.
 */
export function ChildTickets({
  parent,
  items,
  canEdit,
  assigneeName,
  linkTo,
  onStatus,
  onCreate,
}: {
  parent: Ticket
  items: Ticket[]
  canEdit: boolean
  assigneeName: (id: string | null) => string | null
  linkTo: (t: Ticket) => { to: string; state?: unknown }
  onStatus: (t: Ticket, status: TicketStatus) => void
  onCreate: (title: string) => Promise<void>
}) {
  const isEpic = parent.issue_type === 'epic'
  const p = childProgress(items)
  const heading = isEpic ? 'Tickets de l’Epic' : 'Sous-tickets'
  return (
    <Card>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="sous-tickets" className="text-lg">
          {heading}
          {p.total > 0 && ` · ${p.done} sur ${p.total} ${p.done > 1 ? 'terminés' : 'terminé'}`}
        </h2>
        {isEpic && p.points > 0 && (
          <p className="text-sm text-muted tabular-nums">
            {p.donePoints} / {plural(p.points, 'point')}
          </p>
        )}
      </div>
      {p.total > 0 ? (
        <>
          <div className="mt-3">
            <ProgressBar done={p.done} total={p.total} label={`Avancement : ${heading.toLowerCase()}`} />
          </div>
          <ul aria-labelledby="sous-tickets" className="mt-3 space-y-1.5">
            {items.map((t) => {
              const done = t.status === 'fait'
              const link = linkTo(t)
              return (
                <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-button bg-page px-3 py-1.5">
                  <IssueTypeBadge type={t.issue_type} />
                  <Link to={link.to} state={link.state} className={cx('min-w-0 flex-1 basis-48 text-sm font-medium [overflow-wrap:anywhere] hover:underline', done ? 'text-muted line-through' : 'text-heading')}>
                    #{t.ticket_number} · {t.title}
                  </Link>
                  <PointsBadge points={t.story_points} />
                  <span className="w-28 truncate text-xs text-muted">{assigneeName(t.assignee_id) ?? 'Non assigné'}</span>
                  <span className="flex w-28 justify-end">
                    <StatusMenu ticket={t} readOnly={!canEdit} onChange={(s) => onStatus(t, s)} />
                  </span>
                </li>
              )
            })}
          </ul>
        </>
      ) : (
        <p className="mt-2 text-sm text-muted">{isEpic ? 'Aucun ticket dans cette Epic pour l’instant.' : 'Découpez ce ticket en étapes plus petites si besoin.'}</p>
      )}
      {canEdit && (
        <div className="mt-3">
          <InlineCreate
            idKey="enfant"
            label={isEpic ? 'Créer un ticket dans l’Epic' : 'Créer un sous-ticket'}
            inputLabel={isEpic ? 'Titre du nouveau ticket de l’Epic' : 'Titre du nouveau sous-ticket'}
            onCreate={onCreate}
          />
        </div>
      )}
    </Card>
  )
}
