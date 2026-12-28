import { STATUS_OPTIONS, PRIORITY_OPTIONS } from './tickets'
import { ISSUE_TYPES, type IssueType, type Ticket, type TicketPriority, type TicketStatus } from '../types'

/** Filtres de la liste « Tickets ». Tous sont lus et écrits dans l'adresse (partage, retour arrière, signets). */
export interface Filters {
  project: string
  /** « ouverts » = tous les statuts sauf « Fait ». */
  status: TicketStatus | 'all' | 'ouverts'
  priority: TicketPriority | 'all'
  /** moi = assignés à la personne connectée ; aucun = non assignés. */
  assignee: 'all' | 'moi' | 'aucun'
  query: string
  source: 'all' | 'helpdesk' | 'interne'
  /** « hors_epic » = tout sauf les Epics (même périmètre que les compteurs du tableau de bord). */
  type: IssueType | 'all' | 'hors_epic'
  /** Date ISO (AAAA-MM-JJ) : seulement les tickets créés à partir de ce jour. */
  since: string
}

export const NO_FILTER: Filters = { project: 'all', status: 'all', priority: 'all', assignee: 'all', query: '', source: 'all', type: 'all', since: '' }
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type SortKey = 'numero' | 'titre' | 'priorite' | 'statut' | 'assigne' | 'creation'
export interface SortState {
  key: SortKey
  dir: 'asc' | 'desc'
}
export const DEFAULT_SORT: SortState = { key: 'creation', dir: 'desc' }
export const PAGE_SIZE = 25
const SORT_KEYS: SortKey[] = ['numero', 'titre', 'priorite', 'statut', 'assigne', 'creation']

export function filtersFromParams(params: URLSearchParams): Filters {
  const status = params.get('statut')
  const priority = params.get('priorite')
  const project = params.get('projet')
  const assignee = params.get('assigne')
  const origin = params.get('origine')
  const type = params.get('type')
  return {
    project: project && UUID.test(project) ? project : 'all',
    status: status === 'ouverts' ? 'ouverts' : STATUS_OPTIONS.some((o) => o.value === status) ? (status as TicketStatus) : 'all',
    priority: PRIORITY_OPTIONS.some((o) => o.value === priority) ? (priority as TicketPriority) : 'all',
    assignee: assignee === 'moi' ? 'moi' : assignee === 'aucun' ? 'aucun' : 'all',
    query: (params.get('q') ?? '').slice(0, 100),
    source: origin === 'helpdesk' ? 'helpdesk' : origin === 'interne' ? 'interne' : 'all',
    type: type === 'hors_epic' || (ISSUE_TYPES as readonly string[]).includes(type ?? '') ? (type as Filters['type']) : 'all',
    since: /^\d{4}-\d{2}-\d{2}$/.test(params.get('depuis') ?? '') ? (params.get('depuis') as string) : '',
  }
}

export function sortFromParams(params: URLSearchParams): SortState {
  const [key, dir] = (params.get('tri') ?? '').split(':')
  return SORT_KEYS.includes(key as SortKey) ? { key: key as SortKey, dir: dir === 'asc' ? 'asc' : 'desc' } : DEFAULT_SORT
}

export function pageFromParams(params: URLSearchParams): number {
  const n = Number(params.get('page'))
  return Number.isInteger(n) && n >= 1 ? n : 1
}

/** Écrit filtres, tri et page dans l'adresse (les valeurs par défaut sont omises pour garder des adresses courtes). */
export function toParams(filters: Filters, sort: SortState, page: number): URLSearchParams {
  const p = new URLSearchParams()
  if (filters.project !== 'all') p.set('projet', filters.project)
  if (filters.status !== 'all') p.set('statut', filters.status)
  if (filters.priority !== 'all') p.set('priorite', filters.priority)
  if (filters.assignee !== 'all') p.set('assigne', filters.assignee)
  if (filters.source !== 'all') p.set('origine', filters.source)
  if (filters.type !== 'all') p.set('type', filters.type)
  if (filters.since) p.set('depuis', filters.since)
  if (filters.query.trim()) p.set('q', filters.query)
  if (sort.key !== DEFAULT_SORT.key || sort.dir !== DEFAULT_SORT.dir) p.set('tri', `${sort.key}:${sort.dir}`)
  if (page > 1) p.set('page', String(page))
  return p
}

export function isFiltering(f: Filters) {
  return JSON.stringify(f) !== JSON.stringify(NO_FILTER)
}

export function matches(t: Ticket, f: Filters, me: string | undefined): boolean {
  const q = f.query.trim().toLowerCase()
  if (f.project !== 'all' && t.project_id !== f.project) return false
  if (f.status === 'ouverts' ? t.status === 'fait' : f.status !== 'all' && t.status !== f.status) return false
  if (f.source !== 'all' && t.source !== f.source) return false
  if (f.type === 'hors_epic' ? t.issue_type === 'epic' : f.type !== 'all' && t.issue_type !== f.type) return false
  if (f.since && new Date(t.created_at) < new Date(`${f.since}T00:00:00`)) return false
  if (f.priority !== 'all' && t.priority !== f.priority) return false
  if (f.assignee === 'moi' && t.assignee_id !== me) return false
  if (f.assignee === 'aucun' && t.assignee_id) return false
  if (q && !t.title.toLowerCase().includes(q) && !String(t.ticket_number).includes(q.replace('#', ''))) return false
  return true
}

const PRIORITY_RANK: Record<TicketPriority, number> = { urgente: 0, haute: 1, normale: 2, basse: 3 }
const STATUS_RANK: Record<TicketStatus, number> = { a_faire: 0, en_cours: 1, bloque: 2, fait: 3 }

/** Tri par colonne ; en cas d'égalité, les plus récents d'abord (ordre stable et prévisible). */
export function sortTickets(list: Ticket[], sort: SortState, nameOf: (id: string | null) => string): Ticket[] {
  const sign = sort.dir === 'asc' ? 1 : -1
  const cmp = (a: Ticket, b: Ticket): number => {
    switch (sort.key) {
      case 'numero':
        return a.ticket_number - b.ticket_number
      case 'titre':
        return a.title.localeCompare(b.title, 'fr', { sensitivity: 'base' })
      case 'priorite':
        return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
      case 'statut':
        return STATUS_RANK[a.status] - STATUS_RANK[b.status]
      case 'assigne': {
        // Les tickets non assignés passent après les autres, quel que soit le sens.
        const na = nameOf(a.assignee_id)
        const nb = nameOf(b.assignee_id)
        if (!na && !nb) return 0
        if (!na) return sort.dir === 'asc' ? 1 : -1
        if (!nb) return sort.dir === 'asc' ? -1 : 1
        return na.localeCompare(nb, 'fr', { sensitivity: 'base' })
      }
      case 'creation':
        return a.created_at.localeCompare(b.created_at)
    }
  }
  return [...list].sort((a, b) => sign * cmp(a, b) || b.created_at.localeCompare(a.created_at))
}

/* --------------------------------- Vues --------------------------------- */

export interface TicketView {
  id: string
  label: string
  filters: Filters
}

/** Vues prêtes à l'emploi, chacune avec son compteur. */
export const BUILTIN_VIEWS: TicketView[] = [
  { id: 'tous', label: 'Tous', filters: NO_FILTER },
  { id: 'moi', label: 'Assignés à moi', filters: { ...NO_FILTER, assignee: 'moi', status: 'ouverts' } },
  { id: 'non-assignes', label: 'Non assignés', filters: { ...NO_FILTER, assignee: 'aucun', status: 'ouverts' } },
  { id: 'urgents', label: 'Urgents ouverts', filters: { ...NO_FILTER, priority: 'urgente', status: 'ouverts' } },
  { id: 'bloques', label: 'Bloqués', filters: { ...NO_FILTER, status: 'bloque' } },
  { id: 'helpdesk', label: 'Demandes helpdesk', filters: { ...NO_FILTER, source: 'helpdesk' } },
]

/** Deux jeux de filtres sont « la même vue » s'ils ne diffèrent que par la recherche saisie. */
export function sameView(a: Filters, b: Filters) {
  return JSON.stringify({ ...a, query: '' }) === JSON.stringify({ ...b, query: '' })
}

/* Vues personnelles : enregistrées dans le navigateur, une liste par personne (pas de table : rien à migrer). */
export interface SavedView {
  id: string
  label: string
  /** Filtres enregistrés sous forme d'adresse (ex. « statut=bloque&projet=… »). */
  search: string
}

const storageKey = (userId: string) => `cockpit.vues-tickets.${userId}`

export function loadSavedViews(userId: string): SavedView[] {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey(userId)) ?? '[]') as unknown
    if (!Array.isArray(raw)) return []
    return raw
      .filter((v): v is SavedView => !!v && typeof v.id === 'string' && typeof v.label === 'string' && typeof v.search === 'string')
      .slice(0, 12)
  } catch {
    return []
  }
}

export function storeSavedViews(userId: string, views: SavedView[]) {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(views.slice(0, 12)))
  } catch {
    /* stockage refusé (navigation privée) : la vue reste valable jusqu'au rechargement */
  }
}
