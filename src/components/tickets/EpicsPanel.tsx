import { ChevronDown, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button, Card, IssueTypeBadge, StatusBadge, cx } from '../ui'
import { plural } from '../../lib/format'
import { childProgress } from '../../lib/issueTypes'
import type { TicketNavState } from '../../lib/ticketContext'
import { usePersisted } from '../../lib/usePersisted'
import type { Ticket } from '../../types'
import { InlineCreate } from './InlineCreate'
import { ProgressBar } from './ProgressBar'

/** Epics d'un projet, au-dessus du backlog : avancement calculé sur leurs tickets, et filtre « voir ses tickets ». */
export function EpicsPanel({
  epics,
  childrenOf,
  open,
  activeEpic,
  onFilter,
  onCreate,
  readOnly,
  storageKey,
}: {
  epics: Ticket[]
  childrenOf: (id: string) => Ticket[]
  open: (t: Ticket) => { to: string; state: TicketNavState }
  /** Epic utilisée comme filtre (sinon « all »). */
  activeEpic: string
  onFilter: (epicId: string) => void
  onCreate: (title: string) => Promise<void>
  readOnly: boolean
  storageKey: string
}) {
  const [state, setState] = usePersisted<'ouvert' | 'replie'>(storageKey, 'ouvert', ['ouvert', 'replie'])
  const expanded = state === 'ouvert'
  if (epics.length === 0 && readOnly) return null
  return (
    <Card padding="none" className="mb-4 overflow-hidden">
      <h2 className="text-sm">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="liste-epics"
          onClick={() => setState(expanded ? 'replie' : 'ouvert')}
          className="flex min-h-10 w-full items-center gap-2 bg-page/60 px-4 text-left font-semibold text-heading"
        >
          {expanded ? <ChevronDown className="size-4 text-muted" aria-hidden="true" /> : <ChevronRight className="size-4 text-muted" aria-hidden="true" />}
          Epics
          <span className="font-normal text-muted">{epics.length === 0 ? 'aucune pour l’instant' : epics.length}</span>
        </button>
      </h2>
      <div id="liste-epics" hidden={!expanded}>
        <ul>
          {epics.map((e) => {
            const p = childProgress(childrenOf(e.id))
            const link = open(e)
            const on = activeEpic === e.id
            return (
              <li key={e.id} className={cx('flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line px-4 py-2.5', on && 'bg-periwinkle-soft/50')}>
                <IssueTypeBadge type="epic" />
                <Link to={link.to} state={link.state} className="min-w-0 flex-1 basis-56 font-semibold text-heading [overflow-wrap:anywhere] hover:underline">
                  <span className="text-sm text-muted">#{e.ticket_number}</span> {e.title}
                </Link>
                <div className="w-44">
                  <p className="mb-1 text-xs text-muted tabular-nums">
                    {p.total === 0 ? 'Aucun ticket' : `${p.done} sur ${p.total} ${p.done > 1 ? 'terminés' : 'terminé'}`}
                    {p.points > 0 && ` · ${p.donePoints} / ${plural(p.points, 'pt')}`}
                  </p>
                  <ProgressBar done={p.done} total={p.total} label={`Avancement de l’Epic n° ${e.ticket_number}`} />
                </div>
                <StatusBadge status={e.status} />
                <Button variant="secondary" size="sm" aria-pressed={on} onClick={() => onFilter(on ? 'all' : e.id)}>
                  {on ? 'Voir tout' : 'Voir ses tickets'}
                  <span className="sr-only"> (Epic n° {e.ticket_number})</span>
                </Button>
              </li>
            )
          })}
        </ul>
        {!readOnly && (
          <div className="border-t border-line px-4 py-2">
            <InlineCreate idKey="epic" label="Créer une Epic" inputLabel="Titre de la nouvelle Epic" placeholder="Titre de l’Epic, puis Entrée" onCreate={onCreate} />
          </div>
        )}
      </div>
    </Card>
  )
}
