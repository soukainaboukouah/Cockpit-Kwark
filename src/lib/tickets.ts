import { PRIORITY_CONFIG, STATUS_CONFIG, type SelectOption } from '../components/ui'
import { TICKET_PRIORITIES, TICKET_STATUSES, TICKET_TYPES, type Ticket, type TicketPriority, type TicketStatus, type TicketType } from '../types'

/*
 * Colonnes lues dans la base. On liste toujours les colonnes (jamais « * ») : les colonnes
 * ai_draft et ai_reason ne sont volontairement pas lisibles depuis l'application.
 */
export const PROJECT_COLUMNS = 'id, name, description, status, created_at, created_by'
export const TICKET_COLUMNS =
  'id, project_id, ticket_number, title, description, status, priority, source, assignee_id, requester_id, ' +
  'requester_name, requester_email, resolved_at, created_at, updated_at, ticket_type, due_date, estimate_minutes, category, ai_category, ai_priority, ai_status, position'
export const COMMENT_COLUMNS = 'id, ticket_id, author_id, author_name, body, visibility, email_status, emailed_to, created_at, updated_at'

export const statusLabel = (s: TicketStatus) => STATUS_CONFIG[s].label
export const priorityLabel = (p: TicketPriority) => PRIORITY_CONFIG[p].label
export const STATUS_OPTIONS = TICKET_STATUSES.map((value) => ({ value, label: STATUS_CONFIG[value].label }))
export const PRIORITY_OPTIONS = TICKET_PRIORITIES.map((value) => ({ value, label: PRIORITY_CONFIG[value].label }))
/** Mêmes listes pour la liste de choix du design system, avec la pastille de couleur du statut / de la priorité. */
export const STATUS_SELECT: SelectOption[] = TICKET_STATUSES.map((value) => ({ value, label: STATUS_CONFIG[value].label, dotClass: STATUS_CONFIG[value].dot }))
export const PRIORITY_SELECT: SelectOption[] = TICKET_PRIORITIES.map((value) => ({ value, label: PRIORITY_CONFIG[value].label, dotClass: PRIORITY_CONFIG[value].dot }))

export const TYPE_LABELS: Record<TicketType, string> = { tache: 'Tâche', bug: 'Bug', evolution: 'Évolution', support: 'Support', autre: 'Autre' }
export const TYPE_OPTIONS = TICKET_TYPES.map((value) => ({ value, label: TYPE_LABELS[value] }))
export const typeLabel = (t: TicketType | null) => (t ? TYPE_LABELS[t] : 'Non précisé')

const PRIORITY_RANK: Record<TicketPriority, number> = { urgente: 0, haute: 1, normale: 2, basse: 3 }

/** Tri du backlog : priorité (urgente d'abord), puis date de création (les plus anciens d'abord). */
export function compareBacklog(a: Ticket, b: Ticket) {
  return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.created_at.localeCompare(b.created_at)
}

/**
 * Tri de « Mon travail » : urgente d'abord, puis échéance la plus proche (sans échéance à la fin),
 * puis date de création la plus ancienne.
 */
export function compareWork(a: Ticket, b: Ticket) {
  const urgent = (t: Ticket) => (t.priority === 'urgente' ? 0 : 1)
  const due = a.due_date && b.due_date ? a.due_date.localeCompare(b.due_date) : a.due_date ? -1 : b.due_date ? 1 : 0
  return urgent(a) - urgent(b) || due || a.created_at.localeCompare(b.created_at)
}

/** Couleur de la pastille d'un projet (stable : dépend de son identifiant). */
const DOT_COLORS = ['bg-mint', 'bg-lavender', 'bg-sky', 'bg-periwinkle']
export function projectDotClass(projectId: string) {
  let h = 0
  for (const ch of projectId) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return DOT_COLORS[h % DOT_COLORS.length]
}

/** Ordre d'affichage du Kanban, colonne par colonne (utile pour « ticket précédent / suivant »). */
export function kanbanOrder(tickets: Ticket[]): Ticket[] {
  const order: Ticket[] = []
  for (const status of TICKET_STATUSES) {
    const list = tickets.filter((t) => t.status === status)
    if (status === 'fait') list.sort((a, b) => (b.resolved_at ?? '').localeCompare(a.resolved_at ?? ''))
    else list.sort(compareBacklog)
    order.push(...list)
  }
  return order
}
