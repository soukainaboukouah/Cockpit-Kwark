import { Badge } from '../ui'
import type { TicketSource } from '../../types'

export function SourceBadge({ source }: { source: TicketSource }) {
  return source === 'helpdesk' ? <Badge tone="primary">Helpdesk</Badge> : <Badge>Interne</Badge>
}
