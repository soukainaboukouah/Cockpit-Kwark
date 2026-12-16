import { Link, useNavigate } from 'react-router-dom'
import { Card, PriorityBadge, StatusBadge } from '../ui'
import { formatShortDate } from '../../lib/format'
import { rowLinkProps, type TicketNavState } from '../../lib/ticketContext'
import type { MemberOption, Ticket } from '../../types'
import { AiBadge } from './AiBadge'
import { AssigneeControl } from './AssigneeControl'
import { SourceBadge } from './SourceBadge'

/** Backlog : tickets non terminés, déjà triés par l'appelant (priorité puis date). Toute la ligne ouvre le ticket. */
export function BacklogList({
  tickets,
  assigneeName,
  open,
  meId,
  members,
  onAssign,
  readOnly = false,
}: {
  tickets: Ticket[]
  assigneeName: (id: string | null) => string | null
  open: (ticket: Ticket) => { to: string; state: TicketNavState }
  meId: string | null
  members: MemberOption[]
  onAssign: (ticket: Ticket, assigneeId: string | null) => void
  readOnly?: boolean
}) {
  const navigate = useNavigate()
  return (
    <Card padding="none" className="overflow-hidden">
      <ul className="divide-y divide-line">
        {tickets.map((t) => {
          const target = open(t)
          return (
            <li
              key={t.id}
              {...rowLinkProps(navigate, target.to, target.state)}
              className="grid cursor-pointer gap-x-4 gap-y-2 px-5 py-4 hover:bg-page md:grid-cols-[4.5rem_minmax(0,1fr)_auto_auto_auto_3rem] md:items-center"
            >
              <span className="text-sm font-semibold text-muted">#{t.ticket_number}</span>
              <span className="flex min-w-0 flex-wrap items-center gap-2">
                <Link to={target.to} state={target.state} className="font-semibold text-navy [overflow-wrap:anywhere] hover:underline">
                  {t.title}
                </Link>
                <SourceBadge source={t.source} />
                <AiBadge status={t.ai_status} />
              </span>
              <PriorityBadge priority={t.priority} className="justify-self-start" />
              <StatusBadge status={t.status} className="justify-self-start" />
              <AssigneeControl
                ticketNumber={t.ticket_number}
                assigneeId={t.assignee_id}
                assigneeName={assigneeName(t.assignee_id)}
                meId={meId}
                members={members}
                onAssign={(id) => onAssign(t, id)}
                disabled={readOnly}
                className="justify-self-start"
              />
              <span className="text-xs text-muted md:text-right">{formatShortDate(t.created_at)}</span>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
