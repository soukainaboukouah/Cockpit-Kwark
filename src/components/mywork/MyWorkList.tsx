import { ChevronDown, ChevronRight } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BACKLOG_GROUPS } from '../../lib/projectView'
import { plural } from '../../lib/format'
import { compareWork } from '../../lib/tickets'
import { rowLinkProps, type TicketNavState } from '../../lib/ticketContext'
import { formatHours } from '../../lib/timesheet'
import type { Ticket, TicketStatus } from '../../types'
import { Card, cx, DateText, IssueTypeBadge, PRIORITY_CONFIG, PriorityBadge, STATUS_CONFIG } from '../ui'

/**
 * Vue Liste de « Mon travail » : mes tickets groupés par statut (En cours, À faire, Bloqué, Fait), comme le backlog d'un projet.
 * Une ligne = un ticket (numéro, titre, projet, priorité, échéance, temps passé, action). Les groupes se replient.
 */
export function MyWorkList({
  tickets,
  doneOpen,
  onToggleDone,
  doneDays,
  projectName,
  timeSpent,
  action,
  open,
}: {
  tickets: Ticket[]
  doneOpen: boolean
  onToggleDone: () => void
  doneDays: number
  projectName: (t: Ticket) => string | null
  timeSpent: (t: Ticket) => number | null
  action: (t: Ticket) => ReactNode
  open: (t: Ticket) => { to: string; state: TicketNavState }
}) {
  const [closed, setClosed] = useState<Set<TicketStatus>>(new Set())
  const toggle = (s: TicketStatus) => {
    if (s === 'fait') return onToggleDone()
    setClosed((prev) => {
      const next = new Set(prev)
      if (next.has(s)) next.delete(s)
      else next.add(s)
      return next
    })
  }
  return (
    <div className="space-y-3">
      {BACKLOG_GROUPS.map((status) => {
        const list = tickets
          .filter((t) => t.status === status)
          .sort(status === 'fait' ? (a, b) => (b.resolved_at ?? '').localeCompare(a.resolved_at ?? '') : compareWork)
        const expanded = status === 'fait' ? doneOpen : !closed.has(status)
        const cfg = STATUS_CONFIG[status]
        const Chevron = expanded ? ChevronDown : ChevronRight
        return (
          <Card key={status} padding="none" className="overflow-hidden">
            <h3 className="text-sm">
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={`liste-${status}`}
                onClick={() => toggle(status)}
                className="flex w-full items-center gap-2 bg-page px-4 py-3 text-left hover:bg-neutral-soft focus-visible:bg-neutral-soft"
              >
                <Chevron className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                <span aria-hidden="true" className={cx('h-2.5 w-2.5 rounded-full', cfg.dot)} />
                <span className="font-semibold text-heading">{cfg.label}</span>
                <span className="text-xs font-semibold text-muted" aria-label={plural(list.length, 'ticket')}>
                  {list.length}
                </span>
                {status === 'fait' && !expanded && <span className="ml-2 text-xs font-normal text-muted">{plural(list.length, 'fait', 'faits')} ces {doneDays} derniers jours</span>}
              </button>
            </h3>
            {expanded && (
              <ul id={`liste-${status}`} aria-label={`Tickets « ${cfg.label} »`} className="divide-y divide-line">
                {list.length === 0 && <li className="px-4 py-4 text-sm text-muted">Aucun ticket.</li>}
                {list.map((t) => (
                  <Row key={t.id} ticket={t} project={projectName(t)} minutes={timeSpent(t)} action={action(t)} open={open(t)} />
                ))}
              </ul>
            )}
          </Card>
        )
      })}
    </div>
  )
}

function Row({ ticket, project, minutes, action, open }: { ticket: Ticket; project: string | null; minutes: number | null; action: ReactNode; open: { to: string; state: TicketNavState } }) {
  const navigate = useNavigate()
  const priority = PRIORITY_CONFIG[ticket.priority]
  return (
    <li {...rowLinkProps(navigate, open.to, open.state)} className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 hover:bg-page">
      <span className="w-14 shrink-0 text-xs font-semibold text-muted">#{ticket.ticket_number}</span>
      <IssueTypeBadge type={ticket.issue_type} />
      <div className="min-w-0 flex-1 basis-56">
        <Link to={open.to} state={open.state} className="block truncate font-semibold text-heading hover:underline">
          {ticket.title}
        </Link>
        {project && <p className="truncate text-xs text-muted">{project}</p>}
      </div>
      <span className="hidden shrink-0 sm:inline">
        <PriorityBadge priority={ticket.priority} />
      </span>
      <span className="sm:hidden">
        <span aria-hidden="true" className={cx('inline-block size-2.5 rounded-full', priority.dot)} />
        <span className="sr-only">Priorité {priority.label.toLowerCase()}</span>
      </span>
      <span className="w-20 shrink-0 text-xs text-muted">{ticket.due_date ? <>Pour le <DateText value={ticket.due_date} /></> : ''}</span>
      <span className="w-24 shrink-0 text-xs text-muted tabular-nums">{minutes == null ? '' : minutes > 0 ? `${formatHours(minutes)} h passées` : 'Pas d’heures'}</span>
      <span className="ml-auto shrink-0">{action}</span>
    </li>
  )
}
