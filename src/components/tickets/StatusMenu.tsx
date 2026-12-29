import { ChevronDown } from 'lucide-react'
import { Menu, STATUS_CONFIG, StatusBadge } from '../ui'
import { STATUS_OPTIONS } from '../../lib/tickets'
import type { Ticket, TicketStatus } from '../../types'

/** Statut d'un ticket, modifiable sur place (simple étiquette en lecture seule). */
export function StatusMenu({ ticket: t, readOnly = false, onChange }: { ticket: Ticket; readOnly?: boolean; onChange: (status: TicketStatus) => void }) {
  if (readOnly) return <StatusBadge status={t.status} />
  return (
    <Menu
      label={`Statut du ticket n° ${t.ticket_number}`}
      align="start"
      items={STATUS_OPTIONS.map((o) => ({ label: o.label, checked: o.value === t.status, onSelect: () => o.value !== t.status && onChange(o.value) }))}
      trigger={(props) => (
        <button {...props} type="button" aria-label={`Statut du ticket n° ${t.ticket_number} : ${STATUS_CONFIG[t.status].label}. Modifier`} className="inline-flex min-h-8 items-center gap-0.5 rounded-badge hover:bg-surface">
          <StatusBadge status={t.status} />
          <ChevronDown className="size-3.5 text-muted" aria-hidden="true" />
        </button>
      )}
    />
  )
}
