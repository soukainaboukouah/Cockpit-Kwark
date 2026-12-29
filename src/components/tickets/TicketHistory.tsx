import { History } from 'lucide-react'
import { eventText } from '../../lib/ticketFiche'
import type { TicketEvent } from '../../types'
import { DateText, EmptyState } from '../ui'

/** Onglet « Historique » : qui a changé quoi, et quand (écrit par la base, jamais modifiable). */
export function TicketHistory({ events }: { events: TicketEvent[] }) {
  if (events.length === 0) {
    return <EmptyState icon={History} title="Aucun changement enregistré" description="Les changements de statut, de priorité, d’assignation, de type, de story points, de ticket parent, de sprint, d’échéance et de temps prévu apparaîtront ici." />
  }
  return (
    <ol className="space-y-2" aria-label="Historique des changements, du plus récent au plus ancien">
      {[...events].reverse().map((e) => (
        <li key={e.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 rounded-button border border-line bg-surface px-4 py-2.5 text-sm">
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{eventText(e)}</span>
          <span className="text-xs text-muted">
            {e.actor_name ?? 'Système'} · <DateText value={e.created_at} />
          </span>
        </li>
      ))}
    </ol>
  )
}
