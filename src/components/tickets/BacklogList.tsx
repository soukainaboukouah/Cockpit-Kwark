import { Link } from 'react-router-dom'
import { Avatar, Card, PriorityBadge, StatusBadge } from '../ui'
import { formatShortDate } from '../../lib/format'
import type { Ticket } from '../../types'
import { AiBadge } from './AiBadge'
import { SourceBadge } from './SourceBadge'

/** Backlog : tickets non terminés, déjà triés par l'appelant (priorité puis date). */
export function BacklogList({ tickets, assigneeName }: { tickets: Ticket[]; assigneeName: (id: string | null) => string | null }) {
  return (
    <Card padding="none" className="overflow-hidden">
      <ul className="divide-y divide-line">
        {tickets.map((t) => {
          const who = assigneeName(t.assignee_id)
          return (
            <li key={t.id}>
              <Link
                to={`/tickets/${t.ticket_number}`}
                className="grid gap-x-4 gap-y-2 px-5 py-4 hover:bg-page focus-visible:outline-offset-[-2px] md:grid-cols-[4.5rem_minmax(0,1fr)_auto_auto_2rem_3rem] md:items-center"
              >
                <span className="text-sm font-semibold text-muted">#{t.ticket_number}</span>
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-semibold text-navy">{t.title}</span>
                  <SourceBadge source={t.source} />
                  <AiBadge status={t.ai_status} />
                </span>
                <PriorityBadge priority={t.priority} className="justify-self-start" />
                <StatusBadge status={t.status} className="justify-self-start" />
                {who ? <Avatar name={who} /> : <span className="text-xs text-muted">Non assigné</span>}
                <span className="text-xs text-muted md:text-right">{formatShortDate(t.created_at)}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
