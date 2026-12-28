import { Plus, Ticket as TicketIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { assignTicket } from '../lib/assign'
import { notifyAssignment } from '../lib/email'
import { useScrollRestore, type TicketNavState } from '../lib/ticketContext'
import { BacklogTable } from '../components/tickets/BacklogTable'
import { EpicsPanel } from '../components/tickets/EpicsPanel'
import { ProjectToolbar } from '../components/tickets/ProjectToolbar'
import { KanbanBoard } from '../components/tickets/KanbanBoard'
import { TicketFormModal } from '../components/tickets/TicketFormModal'
import { Alert, Button, EmptyState, Loader, PageHeader, Tabs, useToast, type TabItem } from '../components/ui'
import { frenchError } from '../lib/errors'
import { plural } from '../lib/format'
import { childProgress, groupChildren } from '../lib/issueTypes'
import { supabase } from '../lib/supabase'
import { useTicketsRealtime } from '../lib/useTicketsRealtime'
import { PROJECT_COLUMNS, TICKET_COLUMNS, kanbanOrder } from '../lib/tickets'
import { PATCH_KEYS, backlogOrder, filtersFromParams, isFiltering, isListed, matches, NO_FILTERS, writeFilters, type Filters, type Patch } from '../lib/projectView'
import type { MemberOption, Project, Ticket, TicketStatus } from '../types'

type View = 'backlog' | 'kanban'

export function ProjectPage() {
  const { projectId } = useParams()
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const toast = useToast()
  const { profile } = useAuth()
  const me = profile?.id ?? null
  // Vue : celle de l'adresse, sinon la dernière choisie par cette personne, sinon le Kanban.
  const viewKey = `cockpit:vue-projet:${me ?? 'anonyme'}`
  const stored = (() => {
    try {
      return localStorage.getItem(viewKey)
    } catch {
      return null
    }
  })()
  const requested = params.get('vue') ?? stored
  const view: View = requested === 'backlog' ? 'backlog' : 'kanban'
  // Filtres : dans l'adresse, pour retrouver la même vue en revenant d'une fiche ticket.
  const filters: Filters = filtersFromParams(params)
  const setFilters = (patch: Partial<Filters>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        writeFilters(next, { ...filters, ...patch })
        return next
      },
      { replace: true },
    )

  const [project, setProject] = useState<Project | null>(null)
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [members, setMembers] = useState<MemberOption[]>([])
  const [loading, setLoading] = useState(true)
  useScrollRestore(!loading)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [moveError, setMoveError] = useState<string | null>(null)
  const [spent, setSpent] = useState<Map<string, number>>(new Map())

  const load = useCallback(async () => {
    if (!projectId) return
    setError(null)
    const [projectRes, ticketsRes, membersRes, spentRes] = await Promise.all([
      supabase.from('projects').select(PROJECT_COLUMNS).eq('id', projectId).maybeSingle(),
      supabase.from('tickets').select(TICKET_COLUMNS).eq('project_id', projectId).order('created_at', { ascending: true }),
      supabase.from('project_members').select('profile:profiles(id, full_name, email, role)').eq('project_id', projectId),
      supabase.rpc('project_time_spent', { p_project_id: projectId }),
    ])
    const err = projectRes.error ?? ticketsRes.error ?? membersRes.error
    if (err) {
      setError(frenchError(err, 'Impossible de charger ce projet.'))
    } else {
      setProject((projectRes.data as unknown as Project) ?? null)
      setTickets(ticketsRes.data as unknown as Ticket[])
      // Le temps passé est un confort d'affichage : s'il ne se charge pas, le reste de la page fonctionne.
      setSpent(new Map(((spentRes.data ?? []) as { ticket_id: string; minutes: number }[]).map((r) => [r.ticket_id, r.minutes])))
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

  const visible = useMemo(() => tickets.filter((t) => isListed(t, filters) && matches(t, filters)), [tickets, filters])
  const epics = useMemo(() => tickets.filter((t) => t.issue_type === 'epic').sort((a, b) => a.ticket_number - b.ticket_number), [tickets])
  const byId = useMemo(() => new Map(tickets.map((t) => [t.id, t])), [tickets])
  const childrenByParent = useMemo(() => groupChildren(tickets), [tickets])
  const parentOf = useCallback((t: Ticket) => (t.parent_id ? (byId.get(t.parent_id) ?? null) : null), [byId])
  const subtasksOf = useCallback((t: Ticket) => childProgress(childrenByParent.get(t.id) ?? []), [childrenByParent])
  const openVisible = useMemo(() => visible.filter((t) => t.status !== 'fait'), [visible])
  // Même périmètre que le tableau de bord : les Epics ne comptent pas comme des tickets à faire.
  const openCount = tickets.filter((t) => t.status !== 'fait' && t.issue_type !== 'epic').length
  const filtering = isFiltering(filters)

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

  // Contexte transmis à la fiche ticket : retour à cette vue (filtres et défilement compris), précédent / suivant dans cet ordre.
  const navState = useMemo<TicketNavState>(
    () => ({
      from: location.pathname + location.search,
      fromLabel: project?.name ?? 'Projet',
      numbers: (view === 'backlog' ? backlogOrder(visible) : kanbanOrder(visible)).map((t) => t.ticket_number),
    }),
    [location.pathname, location.search, project?.name, view, visible],
  )
  const openTicket = useCallback((t: Ticket) => ({ to: `/projets/${t.project_id}/tickets/${t.ticket_number}`, state: navState }), [navState])
  const assigner = me && members.some((m) => m.id === me) ? me : null

  // Assignation en un clic : l'écran change tout de suite, retour en arrière si la base refuse.
  const onAssign = async (ticket: Ticket, assigneeId: string | null) => {
    setMoveError(null)
    setTickets((prev) => prev.map((t) => (t.id === ticket.id ? { ...t, assignee_id: assigneeId } : t)))
    try {
      const saved = await assignTicket(ticket, assigneeId, me)
      setTickets((prev) => prev.map((t) => (t.id === ticket.id ? saved : t)))
      const who = assigneeId === me ? 'vous' : (assigneeName(assigneeId) ?? 'cette personne')
      toast.success(assigneeId ? `Ticket n° ${ticket.ticket_number} assigné à ${who}.` : `Ticket n° ${ticket.ticket_number} : assignation retirée.`, {
        action: { label: 'Annuler', onClick: () => void onAssign({ ...ticket, assignee_id: assigneeId }, ticket.assignee_id) },
      })
    } catch (e) {
      setTickets((prev) => prev.map((t) => (t.id === ticket.id ? ticket : t)))
      setMoveError(e instanceof Error ? e.message : 'L’assignation n’a pas pu être enregistrée.')
    }
  }

  // Modification sur place ou groupée : l'écran change tout de suite, retour en arrière si la base refuse, « Annuler » dans le toast.
  const applyPatch = async (ids: string[], patch: Patch, message: string) => {
    const before = tickets.filter((t) => ids.includes(t.id))
    if (before.length === 0) return
    setTickets((list) => list.map((t) => (ids.includes(t.id) ? { ...t, ...patch } : t)))
    const { error: updateError } = await supabase.from('tickets').update(patch).in('id', ids)
    if (updateError) {
      setTickets((list) => list.map((t) => before.find((b) => b.id === t.id) ?? t))
      toast.error(frenchError(updateError, 'La modification n’a pas pu être enregistrée. Réessayez.'))
      return
    }
    if (patch.assignee_id && patch.assignee_id !== me) ids.forEach((id) => void notifyAssignment(id))
    toast.success(message, { action: { label: 'Annuler', onClick: () => void undoPatch(before, patch) } })
  }
  const undoPatch = async (before: Ticket[], patch: Patch) => {
    const keys = PATCH_KEYS.filter((k) => k in patch)
    const groups = new Map<string, Ticket[]>()
    for (const t of before) {
      const key = JSON.stringify(keys.map((k) => t[k]))
      groups.set(key, [...(groups.get(key) ?? []), t])
    }
    setTickets((list) => list.map((t) => before.find((b) => b.id === t.id) ?? t))
    let failed = false
    for (const group of groups.values()) {
      const old = Object.fromEntries(keys.map((k) => [k, group[0][k]]))
      const { error: undoError } = await supabase.from('tickets').update(old).in('id', group.map((t) => t.id))
      if (undoError) failed = true
    }
    if (failed) {
      toast.error('L’annulation n’a pas pu être enregistrée : la page va être rechargée.')
      void load()
    } else toast.info('Modification annulée.')
  }

  // Ordre manuel de « À faire » : positions enregistrées en une seule opération.
  const reorder = async (orderedIds: string[]) => {
    const before = tickets
    const rank = new Map(orderedIds.map((id, i) => [id, (i + 1) * 1000]))
    setTickets((list) => list.map((t) => (rank.has(t.id) ? { ...t, position: rank.get(t.id)! } : t)))
    const { error: rpcError } = await supabase.rpc('reorder_tickets', { p_project_id: projectId, p_ids: orderedIds })
    if (rpcError) {
      setTickets(before)
      toast.error(frenchError(rpcError, 'L’ordre n’a pas pu être enregistré. Réessayez.'))
    }
  }

  // « + Créer un ticket » en bas d'un groupe : un titre suffit, le reste se complète dans la fiche.
  const createInGroup = async (status: TicketStatus, title: string) => {
    if (!project) return
    const { data, error: insertError } = await supabase.from('tickets').insert({ project_id: project.id, title, status }).select(TICKET_COLUMNS).single()
    if (insertError) throw new Error(frenchError(insertError, 'Le ticket n’a pas pu être créé. Réessayez.'))
    const created = data as unknown as Ticket
    setTickets((prev) => (prev.some((x) => x.id === created.id) ? prev : [...prev, created]))
    toast.success(`Ticket n° ${created.ticket_number} créé.`)
  }

  const createEpic = async (title: string) => {
    if (!project) return
    const { data, error: insertError } = await supabase.from('tickets').insert({ project_id: project.id, title, issue_type: 'epic' }).select(TICKET_COLUMNS).single()
    if (insertError) throw new Error(frenchError(insertError, 'L’Epic n’a pas pu être créée. Réessayez.'))
    const created = data as unknown as Ticket
    setTickets((prev) => (prev.some((x) => x.id === created.id) ? prev : [...prev, created]))
    toast.success(`Epic n° ${created.ticket_number} créée.`)
  }

  const tabs: TabItem<View>[] = [
    { id: 'backlog', label: 'Backlog', count: openVisible.length },
    { id: 'kanban', label: 'Kanban' },
  ]

  if (loading) return <Loader label="Chargement du projet…" />
  if (error)
    return (
      <div>
        <Alert tone="error">{error}</Alert>
        <Button variant="secondary" className="mt-4" onClick={() => { setLoading(true); void load() }}>
          Réessayer
        </Button>
      </div>
    )
  if (!project)
    return (
      <div>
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
    <div>
      <PageHeader
        eyebrow={`Projets / ${project.name}`}
        title={project.name}
        description={[project.description, plural(members.length, 'membre'), plural(openCount, 'ticket ouvert', 'tickets ouverts')]
          .filter(Boolean)
          .join(' · ')}
        actions={
          <>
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

      <div className="mt-6 flex flex-col gap-3">
        <Tabs
          tabs={tabs}
          value={view}
          label="Vue du projet"
          idPrefix="vue"
          onChange={(id) => {
            try {
              localStorage.setItem(viewKey, id)
            } catch {
              /* sans stockage, la vue n'est simplement pas mémorisée */
            }
            setParams((prev) => { const next = new URLSearchParams(prev); next.set('vue', id); return next }, { replace: true })
          }}
        />
        <ProjectToolbar filters={filters} members={members} epics={epics} onChange={setFilters} onClear={() => setFilters(NO_FILTERS)} />
      </div>

      <div className="mt-6" role="tabpanel" id={`vue-panel-${view}`} aria-labelledby={`vue-${view}`}>
        {view === 'backlog' ? (
          tickets.length === 0 && !filtering ? (
            <EmptyState
              icon={TicketIcon}
              title="Backlog vide"
              description="Aucun ticket n’a encore été créé dans ce projet."
              action={!archived && <Button onClick={() => setCreating(true)}>Créer un ticket</Button>}
            />
          ) : (
            <>
              {moveError && (
                <Alert tone="error" className="mb-4">
                  {moveError}
                </Alert>
              )}
              <EpicsPanel
                epics={epics}
                childrenOf={(id) => childrenByParent.get(id) ?? []}
                open={openTicket}
                activeEpic={filters.epic}
                onFilter={(epic) => setFilters({ epic })}
                onCreate={createEpic}
                readOnly={!!archived}
                storageKey={`kboard:epics:${me ?? 'anonyme'}`}
              />
              <BacklogTable
                tickets={visible}
                assigneeName={assigneeName}
                open={openTicket}
                meId={assigner}
                members={members}
                spent={spent}
                parentOf={parentOf}
                subtasksOf={subtasksOf}
                onPatch={(ids, patch, message) => void applyPatch(ids, patch, message)}
                onAssign={(t, id) => void onAssign(t, id)}
                onReorder={(ids) => void reorder(ids)}
                onCreate={createInGroup}
                readOnly={!!archived}
                filtering={filtering}
                projectName={project.name}
                projectId={project.id}
              />
            </>
          )
        ) : (
          <>
            {moveError && (
              <Alert tone="error" className="mb-4">
                {moveError}
              </Alert>
            )}
            <KanbanBoard
              tickets={visible}
              assigneeName={assigneeName}
              readOnly={!!archived}
              fixedHeight
              onMove={(t, s) => void moveTicket(t, s)}
              options={archived ? { open: openTicket, parentOf, subtasksOf } : { open: openTicket, parentOf, subtasksOf, assign: { meId: assigner, members, onAssign: (t, id) => void onAssign(t, id) } }}
            />
          </>
        )}
      </div>

      {creating && (
        <TicketFormModal
          projectId={project.id}
          members={members}
          epics={epics}
          onClose={() => setCreating(false)}
          onSaved={(t) => {
            setTickets((prev) => (prev.some((x) => x.id === t.id) ? prev : [...prev, t]))
            setCreating(false)
          }}
        />
      )}
    </div>
  )
}
