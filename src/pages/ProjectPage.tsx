import { Plus, Ticket as TicketIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { BacklogList } from '../components/tickets/BacklogList'
import { KanbanBoard } from '../components/tickets/KanbanBoard'
import { TicketFormModal } from '../components/tickets/TicketFormModal'
import { Alert, Button, EmptyState, Input, Loader, PageHeader, SelectField, Tabs, type TabItem } from '../components/ui'
import { frenchError } from '../lib/errors'
import { plural } from '../lib/format'
import { supabase } from '../lib/supabase'
import { useTicketsRealtime } from '../lib/useTicketsRealtime'
import { PRIORITY_OPTIONS, PROJECT_COLUMNS, TICKET_COLUMNS, compareBacklog } from '../lib/tickets'
import type { MemberOption, Project, Ticket, TicketPriority, TicketStatus } from '../types'

type View = 'backlog' | 'kanban'

interface Filters {
  assignee: string // 'all' | 'none' | identifiant
  priority: TicketPriority | 'all'
  query: string
}

function matches(t: Ticket, f: Filters) {
  if (f.assignee === 'none' ? t.assignee_id !== null : f.assignee !== 'all' && t.assignee_id !== f.assignee) return false
  if (f.priority !== 'all' && t.priority !== f.priority) return false
  const q = f.query.trim().toLowerCase()
  return !q || t.title.toLowerCase().includes(q) || String(t.ticket_number).includes(q.replace('#', ''))
}

export function ProjectPage() {
  const { projectId } = useParams()
  const [params, setParams] = useSearchParams()
  const view: View = params.get('vue') === 'kanban' ? 'kanban' : 'backlog'

  const [project, setProject] = useState<Project | null>(null)
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [members, setMembers] = useState<MemberOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filters, setFilters] = useState<Filters>({ assignee: 'all', priority: 'all', query: '' })
  const [creating, setCreating] = useState(false)
  const [moveError, setMoveError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!projectId) return
    setError(null)
    const [projectRes, ticketsRes, membersRes] = await Promise.all([
      supabase.from('projects').select(PROJECT_COLUMNS).eq('id', projectId).maybeSingle(),
      supabase.from('tickets').select(TICKET_COLUMNS).eq('project_id', projectId).order('created_at', { ascending: true }),
      supabase.from('project_members').select('profile:profiles(id, full_name, email, role)').eq('project_id', projectId),
    ])
    const err = projectRes.error ?? ticketsRes.error ?? membersRes.error
    if (err) {
      setError(frenchError(err, 'Impossible de charger ce projet.'))
    } else {
      setProject((projectRes.data as unknown as Project) ?? null)
      setTickets(ticketsRes.data as unknown as Ticket[])
      const people = (membersRes.data as unknown as { profile: (MemberOption & { role: string }) | null }[])
        .map((m) => m.profile)
        .filter((p): p is MemberOption & { role: string } => !!p && p.role !== 'collaborateur')
      setMembers(people.sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email)))
    }
    setLoading(false)
  }, [projectId])

  useEffect(() => {
    setLoading(true)
    void load()
  }, [load])

  // Lien « + Nouveau ticket » de la page « Mon travail » (/projets/…?nouveau=1) : ouvre directement le formulaire.
  useEffect(() => {
    if (loading || params.get('nouveau') !== '1') return
    if (project?.status === 'actif') setCreating(true)
    setParams((prev) => { const next = new URLSearchParams(prev); next.delete('nouveau'); return next }, { replace: true })
  }, [loading, project, params, setParams])

  // Temps réel : les tickets du projet (et leur badge IA) se mettent à jour sans recharger.
  useTicketsRealtime(
    `projet-${projectId}`,
    projectId ? `project_id=eq.${projectId}` : undefined,
    (t) => setTickets((prev) => (prev.some((x) => x.id === t.id) ? prev.map((x) => (x.id === t.id ? t : x)) : [...prev, t])),
    (id) => setTickets((prev) => prev.filter((x) => x.id !== id)),
    () => void load(),
  )

  const names = useMemo(() => new Map(members.map((m) => [m.id, m.full_name || m.email])), [members])
  const assigneeName = useCallback((id: string | null) => (id ? (names.get(id) ?? 'Membre du projet') : null), [names])

  const visible = useMemo(() => tickets.filter((t) => matches(t, filters)), [tickets, filters])
  const backlog = useMemo(() => visible.filter((t) => t.status !== 'fait').sort(compareBacklog), [visible])
  const openCount = tickets.filter((t) => t.status !== 'fait').length
  const filtering = filters.assignee !== 'all' || filters.priority !== 'all' || filters.query.trim() !== ''

  const archived = project?.status === 'archive'

  // Déplacement d'un ticket : l'écran change tout de suite, puis on revient en arrière si la base refuse.
  const moveTicket = async (ticket: Ticket, status: TicketStatus) => {
    setMoveError(null)
    setTickets((prev) =>
      prev.map((t) => (t.id === ticket.id ? { ...t, status, resolved_at: status === 'fait' ? new Date().toISOString() : null } : t)),
    )
    const { data, error: updateError } = await supabase.from('tickets').update({ status }).eq('id', ticket.id).select(TICKET_COLUMNS).single()
    if (updateError) {
      setTickets((prev) => prev.map((t) => (t.id === ticket.id ? ticket : t)))
      setMoveError(`Le ticket #${ticket.ticket_number} n’a pas pu être déplacé : ${frenchError(updateError, 'réessayez dans un instant.')}`)
      return
    }
    setTickets((prev) => prev.map((t) => (t.id === ticket.id ? (data as unknown as Ticket) : t)))
  }

  const tabs: TabItem<View>[] = [
    { id: 'backlog', label: 'Backlog', count: backlog.length },
    { id: 'kanban', label: 'Kanban' },
  ]

  if (loading) return <Loader label="Chargement du projet…" />
  if (error)
    return (
      <div className="mx-auto max-w-6xl">
        <Alert tone="error">{error}</Alert>
        <Button variant="secondary" className="mt-4" onClick={() => void load()}>
          Réessayer
        </Button>
      </div>
    )
  if (!project)
    return (
      <div className="mx-auto max-w-6xl">
        <EmptyState
          title="Projet introuvable"
          description="Ce projet n’existe pas, ou vous n’y avez pas accès."
          action={
            <Link to="/projets" className="text-sm font-semibold text-periwinkle-pressed hover:underline">
              ← Retour aux projets
            </Link>
          }
        />
      </div>
    )

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow={`Projets / ${project.name}`}
        title={project.name}
        description={[project.description, plural(members.length, 'membre'), plural(openCount, 'ticket ouvert', 'tickets ouverts')]
          .filter(Boolean)
          .join(' · ')}
        actions={
          <>
            <Input
              label="Rechercher un ticket"
              hideLabel
              type="search"
              placeholder="Rechercher un ticket"
              value={filters.query}
              onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
              className="w-56"
            />
            {!archived && (
              <Button onClick={() => setCreating(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Nouveau ticket
              </Button>
            )}
          </>
        }
      />

      {project.status === 'archive' && (
        <Alert tone="warning" className="mt-6">
          Ce projet est archivé : il est en lecture seule et ne peut plus recevoir de nouveaux tickets.
        </Alert>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Tabs
          tabs={tabs}
          value={view}
          label="Vue du projet"
          idPrefix="vue"
          onChange={(id) => setParams(id === 'backlog' ? {} : { vue: id }, { replace: true })}
        />
        <div className="flex flex-wrap items-center gap-3">
          <SelectField
            label="Assigné à"
            hideLabel
            value={filters.assignee}
            onChange={(e) => setFilters((f) => ({ ...f, assignee: e.target.value }))}
          >
            <option value="all">Assigné : tout le monde</option>
            <option value="none">Non assigné</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.full_name || m.email}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Priorité"
            hideLabel
            value={filters.priority}
            onChange={(e) => setFilters((f) => ({ ...f, priority: e.target.value as Filters['priority'] }))}
          >
            <option value="all">Priorité : toutes</option>
            {PRIORITY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </SelectField>
          {filtering && (
            <Button variant="ghost" size="sm" onClick={() => setFilters({ assignee: 'all', priority: 'all', query: '' })}>
              Effacer les filtres
            </Button>
          )}
        </div>
      </div>

      <div className="mt-6" role="tabpanel" id={`vue-panel-${view}`} aria-labelledby={`vue-${view}`}>
        {view === 'backlog' ? (
          backlog.length > 0 ? (
            <BacklogList tickets={backlog} assigneeName={assigneeName} />
          ) : (
            <EmptyState
              icon={TicketIcon}
              title={filtering ? 'Aucun ticket ne correspond' : 'Backlog vide'}
              description={filtering ? 'Modifiez ou effacez les filtres pour voir d’autres tickets.' : 'Tous les tickets de ce projet sont terminés, ou aucun n’a encore été créé.'}
              action={!filtering && !archived && <Button onClick={() => setCreating(true)}>Créer un ticket</Button>}
            />
          )
        ) : (
          <>
            {moveError && (
              <Alert tone="error" className="mb-4">
                {moveError}
              </Alert>
            )}
            <KanbanBoard tickets={visible} assigneeName={assigneeName} readOnly={!!archived} onMove={(t, s) => void moveTicket(t, s)} />
          </>
        )}
      </div>

      {creating && (
        <TicketFormModal
          projectId={project.id}
          members={members}
          onClose={() => setCreating(false)}
          onSaved={(t) => {
            setTickets((prev) => [...prev, t])
            setCreating(false)
          }}
        />
      )}
    </div>
  )
}
