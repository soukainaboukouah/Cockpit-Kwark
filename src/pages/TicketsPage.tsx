import { Ticket as TicketIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AiBadge } from '../components/tickets/AiBadge'
import { SourceBadge } from '../components/tickets/SourceBadge'
import { useTicketsRealtime } from '../lib/useTicketsRealtime'
import { Alert, Avatar, Button, Card, Checkbox, EmptyState, Input, Loader, PageHeader, PriorityBadge, SelectField, StatusBadge } from '../components/ui'
import { useAuth } from '../auth/AuthProvider'
import { frenchError } from '../lib/errors'
import { formatShortDate, plural } from '../lib/format'
import { supabase } from '../lib/supabase'
import { PRIORITY_OPTIONS, PROJECT_COLUMNS, STATUS_OPTIONS, TICKET_COLUMNS } from '../lib/tickets'
import type { Project, Ticket, TicketPriority, TicketStatus } from '../types'

interface Filters {
  project: string
  /** « ouverts » = tous les statuts sauf « Fait » (lien des cartes du tableau de bord). */
  status: TicketStatus | 'all' | 'ouverts'
  priority: TicketPriority | 'all'
  mine: boolean
  query: string
  source: 'all' | 'helpdesk' | 'interne'
  /** Date ISO (AAAA-MM-JJ) : seulement les tickets créés à partir de ce jour (lien « nouvelles demandes de la semaine »). */
  since: string
}

const NO_FILTER: Filters = { project: 'all', status: 'all', priority: 'all', mine: false, query: '', source: 'all', since: '' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Filtres de départ lus dans l'adresse (ex. /tickets?statut=bloque&projet=…, liens du tableau de bord ; /tickets?assigne=moi, liens de « Mon travail »). */
function filtersFromUrl(params: URLSearchParams): Filters {
  const status = params.get('statut')
  const priority = params.get('priorite')
  const project = params.get('projet')
  return {
    ...NO_FILTER,
    status: status === 'ouverts' ? 'ouverts' : STATUS_OPTIONS.some((o) => o.value === status) ? (status as TicketStatus) : 'all',
    priority: PRIORITY_OPTIONS.some((o) => o.value === priority) ? (priority as TicketPriority) : 'all',
    project: project && UUID.test(project) ? project : 'all',
    mine: params.get('assigne') === 'moi',
    source: params.get('origine') === 'helpdesk' ? 'helpdesk' : params.get('origine') === 'interne' ? 'interne' : 'all',
    since: /^\d{4}-\d{2}-\d{2}$/.test(params.get('depuis') ?? '') ? (params.get('depuis') as string) : '',
  }
}

/** « Tickets » : tous les tickets des projets accessibles (la base filtre selon le rôle), avec filtres. */
export function TicketsPage() {
  const { profile } = useAuth()
  const [params] = useSearchParams()
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [people, setPeople] = useState<Map<string, string>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filters, setFilters] = useState<Filters>(() => filtersFromUrl(params))

  const load = useCallback(async () => {
    setError(null)
    const [ticketsRes, projectsRes, peopleRes] = await Promise.all([
      supabase.from('tickets').select(TICKET_COLUMNS).order('updated_at', { ascending: false }).limit(1000),
      supabase.from('projects').select(PROJECT_COLUMNS).order('name'),
      supabase.from('profiles').select('id, full_name, email'),
    ])
    const err = ticketsRes.error ?? projectsRes.error ?? peopleRes.error
    if (err) setError(frenchError(err, 'Impossible de charger les tickets.'))
    else {
      setTickets(ticketsRes.data as unknown as Ticket[])
      setProjects(projectsRes.data as unknown as Project[])
      setPeople(new Map((peopleRes.data as { id: string; full_name: string; email: string }[]).map((p) => [p.id, p.full_name || p.email])))
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // Temps réel : un ticket qui arrive ou change apparaît tout de suite, sans recharger.
  useTicketsRealtime(
    'page',
    undefined,
    (t) => setTickets((prev) => (prev.some((x) => x.id === t.id) ? prev.map((x) => (x.id === t.id ? t : x)) : [t, ...prev])),
    (id) => setTickets((prev) => prev.filter((x) => x.id !== id)),
    () => void load(),
  )

  const projectName = useMemo(() => new Map(projects.map((p) => [p.id, p.name])), [projects])

  const visible = useMemo(() => {
    const q = filters.query.trim().toLowerCase()
    return tickets.filter((t) => {
      if (filters.project !== 'all' && t.project_id !== filters.project) return false
      if (filters.status === 'ouverts' ? t.status === 'fait' : filters.status !== 'all' && t.status !== filters.status) return false
      if (filters.source !== 'all' && t.source !== filters.source) return false
      if (filters.since && new Date(t.created_at) < new Date(`${filters.since}T00:00:00`)) return false
      if (filters.priority !== 'all' && t.priority !== filters.priority) return false
      if (filters.mine && t.assignee_id !== profile?.id) return false
      if (q && !t.title.toLowerCase().includes(q) && !String(t.ticket_number).includes(q.replace('#', ''))) return false
      return true
    })
  }, [tickets, filters, profile])

  const filtering = JSON.stringify(filters) !== JSON.stringify(NO_FILTER)
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => setFilters((f) => ({ ...f, [key]: value }))

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tickets"
        description={loading ? undefined : `${plural(visible.length, 'ticket')}${filtering ? ` sur ${tickets.length}` : ''}`}
      />

      {loading && <Loader label="Chargement des tickets…" />}
      {error && (
        <div className="space-y-3">
          <Alert tone="error">{error}</Alert>
          <Button variant="secondary" onClick={() => { setLoading(true); void load() }}>
            Réessayer
          </Button>
        </div>
      )}

      {!loading && !error && (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <Input label="Rechercher un ticket" hideLabel placeholder="Rechercher un ticket" value={filters.query} onChange={(e) => set('query', e.target.value)} className="w-full sm:w-64" />
            <SelectField label="Projet" hideLabel value={filters.project} onChange={(e) => set('project', e.target.value)}>
              <option value="all">Projet : tous</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.status === 'archive' ? ' (archivé)' : ''}
                </option>
              ))}
            </SelectField>
            <SelectField label="Statut" hideLabel value={filters.status} onChange={(e) => set('status', e.target.value as Filters['status'])}>
              <option value="all">Statut : tous</option>
              <option value="ouverts">Statut : ouverts (pas faits)</option>
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </SelectField>
            <SelectField label="Priorité" hideLabel value={filters.priority} onChange={(e) => set('priority', e.target.value as Filters['priority'])}>
              <option value="all">Priorité : toutes</option>
              {PRIORITY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </SelectField>
            <SelectField label="Origine" hideLabel value={filters.source} onChange={(e) => set('source', e.target.value as Filters['source'])}>
              <option value="all">Origine : toutes</option>
              <option value="helpdesk">Helpdesk</option>
              <option value="interne">Interne</option>
            </SelectField>
            {filters.since && (
              <Button variant="secondary" size="sm" className="min-h-10" onClick={() => set('since', '')} aria-label={`Retirer le filtre : créés depuis le ${formatShortDate(`${filters.since}T00:00:00`)}`}>
                Depuis le {formatShortDate(`${filters.since}T00:00:00`)} ✕
              </Button>
            )}
            <Checkbox label="Assignés à moi" checked={filters.mine} onChange={(e) => set('mine', e.target.checked)} className="py-2.5" />
            {filtering && (
              <Button variant="ghost" size="sm" onClick={() => setFilters(NO_FILTER)}>
                Réinitialiser
              </Button>
            )}
          </div>

          {tickets.length === 0 && (
            <EmptyState icon={TicketIcon} title="Aucun ticket pour l’instant" description="Les tickets de vos projets apparaîtront ici." />
          )}
          {tickets.length > 0 && visible.length === 0 && (
            <EmptyState
              icon={TicketIcon}
              title="Aucun ticket ne correspond"
              description="Modifiez ou réinitialisez les filtres."
              action={<Button variant="secondary" onClick={() => setFilters(NO_FILTER)}>Réinitialiser les filtres</Button>}
            />
          )}
          {visible.length > 0 && (
            <Card padding="none" className="overflow-hidden">
              <ul className="divide-y divide-line">
                {visible.map((t) => {
                  const who = t.assignee_id ? (people.get(t.assignee_id) ?? 'Membre du projet') : null
                  return (
                    <li key={t.id}>
                      <Link
                        to={`/tickets/${t.ticket_number}`}
                        className="grid gap-x-4 gap-y-2 px-5 py-4 hover:bg-page focus-visible:outline-offset-[-2px] md:grid-cols-[4.5rem_minmax(0,1fr)_auto_auto_2rem_3rem] md:items-center"
                      >
                        <span className="text-sm font-semibold text-muted">#{t.ticket_number}</span>
                        <span className="min-w-0">
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="truncate font-semibold text-navy">{t.title}</span>
                            <SourceBadge source={t.source} />
                            <AiBadge status={t.ai_status} />
                          </span>
                          <span className="block truncate text-xs text-muted">{projectName.get(t.project_id) ?? 'Projet'}</span>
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
          )}
          {tickets.length >= 1000 && <Alert tone="warning">Seuls les 1 000 tickets les plus récents sont affichés : utilisez les filtres.</Alert>}
        </>
      )}
    </div>
  )
}
