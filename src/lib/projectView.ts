import { TICKET_TYPES, type Ticket, type TicketPriority, type TicketSource, type TicketStatus, type TicketType } from '../types'
import { PRIORITY_OPTIONS, compareBacklog } from './tickets'

/** Ce que l'on peut modifier sur place dans le backlog et par les actions groupées. */
export type Patch = Partial<Pick<Ticket, 'status' | 'priority' | 'assignee_id' | 'due_date'>>
export const PATCH_KEYS: (keyof Patch)[] = ['status', 'priority', 'assignee_id', 'due_date']

/** Filtres communs au Kanban et au backlog d'un projet (écrits dans l'adresse). */
export interface Filters {
  assignee: string // 'all' | 'none' | identifiant
  priority: TicketPriority | 'all'
  type: TicketType | 'none' | 'all'
  origin: TicketSource | 'all'
  query: string
}

export const NO_FILTERS: Filters = { assignee: 'all', priority: 'all', type: 'all', origin: 'all', query: '' }

export function filtersFromParams(params: URLSearchParams): Filters {
  const priority = params.get('priorite')
  const type = params.get('type')
  const origin = params.get('origine')
  return {
    assignee: params.get('assigne') ?? 'all',
    priority: (PRIORITY_OPTIONS.some((o) => o.value === priority) ? priority : 'all') as Filters['priority'],
    type: (type === 'none' || (TICKET_TYPES as readonly string[]).includes(type ?? '') ? type : 'all') as Filters['type'],
    origin: (origin === 'interne' || origin === 'helpdesk' ? origin : 'all') as Filters['origin'],
    query: params.get('q') ?? '',
  }
}

/** Écrit les filtres dans l'adresse (les valeurs « tout » sont retirées pour garder une adresse courte). */
export function writeFilters(next: URLSearchParams, f: Filters) {
  const write = (key: string, value: string, empty: string) => (value && value !== empty ? next.set(key, value) : next.delete(key))
  write('assigne', f.assignee, 'all')
  write('priorite', f.priority, 'all')
  write('type', f.type, 'all')
  write('origine', f.origin, 'all')
  write('q', f.query, '')
}

export const isFiltering = (f: Filters) => f.assignee !== 'all' || f.priority !== 'all' || f.type !== 'all' || f.origin !== 'all' || f.query.trim() !== ''

export function matches(t: Ticket, f: Filters) {
  if (f.assignee === 'none' ? t.assignee_id !== null : f.assignee !== 'all' && t.assignee_id !== f.assignee) return false
  if (f.priority !== 'all' && t.priority !== f.priority) return false
  if (f.type === 'none' ? t.ticket_type !== null : f.type !== 'all' && t.ticket_type !== f.type) return false
  if (f.origin !== 'all' && t.source !== f.origin) return false
  const q = f.query.trim().toLowerCase()
  return !q || t.title.toLowerCase().includes(q) || String(t.ticket_number).includes(q.replace('#', ''))
}

/** Groupes du backlog, dans l'ordre affiché. « Fait » est replié par défaut. */
export const BACKLOG_GROUPS: TicketStatus[] = ['en_cours', 'a_faire', 'bloque', 'fait']

/**
 * Tri d'un groupe : « À faire » suit l'ordre choisi à la main (les tickets sans position viennent après,
 * triés par priorité puis date) ; « Fait » met les plus récents en premier ; les autres : priorité puis date.
 */
export function sortGroup(status: TicketStatus, list: Ticket[]): Ticket[] {
  const copy = [...list]
  if (status === 'fait') return copy.sort((a, b) => (b.resolved_at ?? '').localeCompare(a.resolved_at ?? ''))
  if (status === 'a_faire') {
    return copy.sort((a, b) => {
      if (a.position != null && b.position != null) return a.position - b.position
      if (a.position != null) return -1
      if (b.position != null) return 1
      return compareBacklog(a, b)
    })
  }
  return copy.sort(compareBacklog)
}

/** Ordre complet du backlog (groupe par groupe), utile pour « ticket précédent / suivant ». */
export function backlogOrder(tickets: Ticket[]): Ticket[] {
  return BACKLOG_GROUPS.flatMap((s) => sortGroup(s, tickets.filter((t) => t.status === s)))
}

/** Déplace un élément d'une place à une autre (sans toucher au tableau d'origine). */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}
