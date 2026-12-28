import { Plus, Rocket, Ticket as TicketIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { assignTicket } from '../lib/assign'
import { notifyAssignment } from '../lib/email'
import { useScrollRestore, type TicketNavState } from '../lib/ticketContext'
import { BacklogTable } from '../components/tickets/BacklogTable'
import { EpicsPanel } from '../components/tickets/EpicsPanel'
import { ProjectToolbar } from '../components/tickets/ProjectToolbar'
import { KanbanBoard } from '../components/tickets/KanbanBoard'
import { CompleteSprintModal, SprintFormModal } from '../components/tickets/SprintModals'
import { SprintSummary } from '../components/tickets/SprintSummary'
import { TicketFormModal } from '../components/tickets/TicketFormModal'
import { Alert, Button, Card, ConfirmModal, EmptyState, Loader, PageHeader, Tabs, useToast, type TabItem } from '../components/ui'
import { frenchError } from '../lib/errors'
import { formatDay, plural } from '../lib/format'
import { childProgress, groupChildren } from '../lib/issueTypes'
import { SPRINT_COLUMNS, backlogBlocks, completeSprint, createSprint, deleteSprint, loadBlockers, reportText, sprintStats, startSprint, updateSprint } from '../lib/sprints'
import { supabase } from '../lib/supabase'
import { useRealtimeRefresh } from '../lib/useRealtimeRefresh'
import { useTicketsRealtime } from '../lib/useTicketsRealtime'
import { PROJECT_COLUMNS, TICKET_COLUMNS, kanbanOrder, statusLabel } from '../lib/tickets'
import { PATCH_KEYS, filtersFromParams, isFiltering, isListed, matches, matchesOnBoard, NO_FILTERS, writeFilters, type Filters, type Patch } from '../lib/projectView'
import type { MemberOption, Project, Sprint, Ticket, TicketStatus } from '../types'

type View = 'backlog' | 'sprint'
type SprintModal = { kind: 'demarrer' | 'modifier' | 'terminer' | 'supprimer'; sprint: Sprint }

export function ProjectPage() {
  const { projectId } = useParams()
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const toast = useToast()
  const { profile } = useAuth()
  const me = profile?.id ?? null
  const viewKey = `cockpit:vue-projet:${me ?? 'anonyme'}`
  const stored = (() => {
    try {
      return localStorage.getItem(viewKey)
    } catch {
      return null
    }
  })()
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
  const [sprints, setSprints] = useState<Sprint[]>([])
  const [sprintSpent, setSprintSpent] = useState<{ id: string; minutes: number } | null>(null)
  const [blockers, setBlockers] = useState<Map<string, number[]>>(new Map())
  const [sprintModal, setSprintModal] = useState<SprintModal | null>(null)
  const [creatingSprint, setCreatingSprint] = useState(false)
  // Sous-tâches dépliées sur le tableau du sprint (gardé ici : la carte change de colonne sans se replier).
  const [opened, setOpened] = useState<Map<string, boolean>>(new Map())

  const active = sprints.find((s) => s.status === 'actif') ?? null
  const planned = sprints.filter((s) => s.status === 'planifie')
  const finished = sprints.filter((s) => s.status === 'termine').sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))
  // Vue : celle de l'adresse, sinon la dernière choisie par cette personne, sinon le sprint en cours s'il y en a un.
  // (« kanban » : ancien nom de la vue, encore présent dans des liens et des navigateurs.)
  const fromUrl = params.get('vue')
  const requested = fromUrl === 'kanban' ? 'sprint' : (fromUrl ?? (stored === 'kanban' ? null : stored))
  const view: View = requested === 'backlog' || requested === 'sprint' ? requested : active ? 'sprint' : 'backlog'
  const setView = (id: View) => {
    try {
      localStorage.setItem(viewKey, id)
    } catch {
      /* sans stockage, la vue n'est simplement pas mémorisée */
    }
    setParams((prev) => { const next = new URLSearchParams(prev); next.set('vue', id); return next }, { replace: true })
  }

  // Autour des sprints : temps passé et blocages. Ce sont des compléments : sans eux, la page fonctionne.
  const loadSprintExtras = useCallback(async (list: Sprint[]) => {
    if (!projectId) return
    const current = list.find((s) => s.status === 'actif')
    const [timeRes, blocked] = await Promise.all([current ? supabase.rpc('sprint_time_spent', { p_sprint_id: current.id }) : null, loadBlockers(projectId)])
    if (current && timeRes && !timeRes.error) setSprintSpent({ id: current.id, minutes: Number(timeRes.data ?? 0) })
    setBlockers(blocked)
  }, [projectId])
  const loadSprints = useCallback(async () => {
    if (!projectId) return
    const { data, error: sprintError } = await supabase.from('sprints').select(SPRINT_COLUMNS).eq('project_id', projectId).order('created_at')
    if (sprintError) return
    setSprints(data as unknown as Sprint[])
    void loadSprintExtras(data as unknown as Sprint[])
  }, [projectId, loadSprintExtras])

  const load = useCallback(async () => {
    if (!projectId) return
    setError(null)
    const [projectRes, ticketsRes, membersRes, spentRes, sprintsRes] = await Promise.all([
      supabase.from('projects').select(PROJECT_COLUMNS).eq('id', projectId).maybeSingle(),
      supabase.from('tickets').select(TICKET_COLUMNS).eq('project_id', projectId).order('created_at', { ascending: true }),
      supabase.from('project_members').select('profile:profiles(id, full_name, email, role)').eq('project_id', projectId),
      supabase.rpc('project_time_spent', { p_project_id: projectId }),
      supabase.from('sprints').select(SPRINT_COLUMNS).eq('project_id', projectId).order('created_at'),
    ])
    const err = projectRes.error ?? ticketsRes.error ?? membersRes.error ?? sprintsRes.error
    if (err) {
      setError(frenchError(err, 'Impossible de charger ce projet.'))
    } else {
      setProject((projectRes.data as unknown as Project) ?? null)
      setTickets(ticketsRes.data as unknown as Ticket[])
      setSprints(sprintsRes.data as unknown as Sprint[])
      void loadSprintExtras(sprintsRes.data as unknown as Sprint[])
      // Le temps passé est un confort d'affichage : s'il ne se charge pas, le reste de la page fonctionne.
      setSpent(new Map(((spentRes.data ?? []) as { ticket_id: string; minutes: number }[]).map((r) => [r.ticket_id, r.minutes])))
      const people = (membersRes.data as unknown as { profile: (MemberOption & { role: string }) | null }[])
        .map((m) => m.profile)
        .filter((p): p is MemberOption & { role: string } => !!p && p.role !== 'collaborateur')
      setMembers(people.sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email)))
    }
    setLoading(false)
  }, [projectId, loadSprintExtras])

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
  useRealtimeRefresh(`sprints-${projectId}`, ['sprints', 'ticket_links', 'time_entries'], () => void loadSprints())

  const names = useMemo(() => new Map(members.map((m) => [m.id, m.full_name || m.email])), [members])
  const assigneeName = useCallback((id: string | null) => (id ? (names.get(id) ?? 'Membre du projet') : null), [names])

  const visible = useMemo(() => tickets.filter((t) => isListed(t, filters) && matches(t, filters)), [tickets, filters])
  const epics = useMemo(() => tickets.filter((t) => t.issue_type === 'epic').sort((a, b) => a.ticket_number - b.ticket_number), [tickets])
  const byId = useMemo(() => new Map(tickets.map((t) => [t.id, t])), [tickets])
  const childrenByParent = useMemo(() => groupChildren(tickets), [tickets])
  const parentOf = useCallback((t: Ticket) => (t.parent_id ? (byId.get(t.parent_id) ?? null) : null), [byId])
  const subtasksOf = useCallback((t: Ticket) => childProgress(childrenByParent.get(t.id) ?? []), [childrenByParent])
  const childrenOf = useCallback((id: string) => childrenByParent.get(id) ?? [], [childrenByParent])
  const blocks = useMemo(() => backlogBlocks(visible, sprints), [visible, sprints])
  // Tableau du sprint : une carte par ticket ; une sous-tâche trouvée par les filtres garde (et déplie) la carte de son parent.
  const activeId = active?.id
  const board = useMemo(
    () => tickets.filter((t) => !!activeId && t.sprint_id === activeId).map((t) => ({ t, why: matchesOnBoard(t, childrenOf(t.id), filters) })).filter((x) => x.why !== 'non'),
    [tickets, activeId, childrenOf, filters],
  )
  const boardTickets = useMemo(() => board.map((x) => x.t), [board])
  const forcedOpen = useMemo(() => new Set(board.filter((x) => x.why === 'sous_tache').map((x) => x.t.id)), [board])
  const statsOf = (s: Sprint) => sprintStats(tickets.filter((t) => t.sprint_id === s.id), childrenOf)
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
      fromLabel: `${project?.name ?? 'Projet'}${view === 'sprint' && active ? ` · ${active.name}` : ''}`,
      scope: view === 'sprint' ? 'dans le sprint' : undefined,
      numbers: (view === 'backlog' ? blocks.flatMap((b) => b.list) : kanbanOrder(boardTickets)).map((t) => t.ticket_number),
    }),
    [location.pathname, location.search, project?.name, view, blocks, boardTickets, active],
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

  // Rangement d'un ticket : son sprint (vide = backlog), puis l'ordre complet de son bloc.
  const placeTicket = async (ticket: Ticket, sprintId: string | null, orderedIds: string[] | null) => {
    const before = tickets
    const changesBlock = ticket.sprint_id !== sprintId
    const rank = new Map((orderedIds ?? []).map((id, i) => [id, (i + 1) * 1000]))
    setTickets((list) => list.map((t) => ({ ...t, sprint_id: t.id === ticket.id ? sprintId : t.sprint_id, position: rank.get(t.id) ?? t.position })))
    if (changesBlock) {
      const { error: updateError } = await supabase.from('tickets').update({ sprint_id: sprintId }).eq('id', ticket.id)
      if (updateError) {
        setTickets(before)
        toast.error(frenchError(updateError, 'Le ticket n’a pas pu être déplacé. Réessayez.'))
        return
      }
      const name = sprints.find((s) => s.id === sprintId)?.name
      toast.success(`Ticket n° ${ticket.ticket_number} : ${name ? `dans « ${name} »` : 'de retour dans le backlog'}.`, {
        action: { label: 'Annuler', onClick: () => void undoPatch([ticket], { sprint_id: sprintId }) },
      })
    }
    if (!orderedIds) return
    const { error: rpcError } = await supabase.rpc('reorder_tickets', { p_project_id: projectId, p_ids: orderedIds })
    if (rpcError) {
      // Le changement de bloc est déjà enregistré : seul l'ordre revient en arrière.
      const old = new Map(before.map((t) => [t.id, t.position]))
      setTickets((list) => list.map((t) => (rank.has(t.id) ? { ...t, position: old.get(t.id) ?? null } : t)))
      toast.error(frenchError(rpcError, 'L’ordre n’a pas pu être enregistré. Réessayez.'))
    }
  }

  // « + Créer un ticket » en bas du backlog : un titre suffit, le reste se complète dans la fiche.
  const createInBacklog = async (title: string) => {
    if (!project) return
    const { data, error: insertError } = await supabase.from('tickets').insert({ project_id: project.id, title }).select(TICKET_COLUMNS).single()
    if (insertError) throw new Error(frenchError(insertError, 'Le ticket n’a pas pu être créé. Réessayez.'))
    const created = data as unknown as Ticket
    setTickets((prev) => (prev.some((x) => x.id === created.id) ? prev : [...prev, created]))
    toast.success(`Ticket n° ${created.ticket_number} créé.`)
  }

  const addSprint = async () => {
    if (!project || creatingSprint) return
    setCreatingSprint(true)
    try {
      const created = await createSprint(project.id)
      setSprints((prev) => (prev.some((s) => s.id === created.id) ? prev : [...prev, created]))
      toast.success(`${created.name} créé. Glissez-y des tickets, puis démarrez-le.`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Le sprint n’a pas pu être créé.')
    }
    setCreatingSprint(false)
  }
  // « Démarrer un sprint » depuis un projet sans sprint actif : le premier sprint prêt, sinon on le prépare dans le backlog.
  const startAny = () => {
    const ready = planned.find((s) => tickets.some((t) => t.sprint_id === s.id))
    if (ready) return setSprintModal({ kind: 'demarrer', sprint: ready })
    setView('backlog')
    if (planned.length === 0) void addSprint()
    else toast.info(`Ajoutez d’abord des tickets à « ${planned[0].name} », puis démarrez-le.`)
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
    { id: 'sprint', label: 'Sprint actif' },
  ]

  const isUnfolded = (t: Ticket) => opened.get(t.id) ?? forcedOpen.has(t.id)
  const toolbar = (
    <div className="mb-4">
      <ProjectToolbar filters={filters} members={members} epics={epics} onChange={setFilters} onClear={() => setFilters(NO_FILTERS)} />
    </div>
  )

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
        eyebrow={`Projets / ${project.name}${view === 'sprint' ? ' · tableau du sprint' : ''}`}
        title={view === 'sprint' ? project.name : 'Backlog'}
        description={[project.description, plural(members.length, 'membre'), plural(openCount, 'ticket ouvert', 'tickets ouverts')]
          .filter(Boolean)
          .join(' · ')}
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <Tabs tabs={tabs} value={view} label="Vue du projet" idPrefix="vue" onChange={setView} />
            {!archived && (
              <Button onClick={() => setCreating(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Nouveau ticket
              </Button>
            )}
          </div>
        }
      />

      {project.status === 'archive' && (
        <Alert tone="warning" className="mt-6">
          Ce projet est archivé : il est en lecture seule et ne peut plus recevoir de nouveaux tickets.
        </Alert>
      )}

      <div className="mt-6" role="tabpanel" id={`vue-panel-${view}`} aria-labelledby={`vue-${view}`}>
        {view === 'backlog' ? (
          <>
            {toolbar}
            {tickets.length === 0 && sprints.length === 0 && !filtering ? (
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
                  childrenOf={childrenOf}
                  open={openTicket}
                  activeEpic={filters.epic}
                  onFilter={(epic) => setFilters({ epic })}
                  onCreate={createEpic}
                  readOnly={!!archived}
                  storageKey={`kboard:epics:${me ?? 'anonyme'}`}
                />
                <BacklogTable
                  tickets={visible}
                  allTickets={tickets}
                  sprints={sprints}
                  sprintActions={{
                    onStart: (sprint) => setSprintModal({ kind: 'demarrer', sprint }),
                    onComplete: (sprint) => setSprintModal({ kind: 'terminer', sprint }),
                    onEdit: (sprint) => setSprintModal({ kind: 'modifier', sprint }),
                    onDelete: (sprint) => setSprintModal({ kind: 'supprimer', sprint }),
                    onCreate: () => void addSprint(),
                    creating: creatingSprint,
                  }}
                  assigneeName={assigneeName}
                  open={openTicket}
                  meId={assigner}
                  members={members}
                  spent={spent}
                  parentOf={parentOf}
                  subtasksOf={subtasksOf}
                  childrenOf={childrenOf}
                  onPatch={(ids, patch, message) => void applyPatch(ids, patch, message)}
                  onAssign={(t, id) => void onAssign(t, id)}
                  onPlace={(t, sprintId, ids) => void placeTicket(t, sprintId, ids)}
                  onCreate={createInBacklog}
                  readOnly={!!archived}
                  filtering={filtering}
                  projectName={project.name}
                  projectId={project.id}
                />
                {finished.length > 0 && (
                  <Card className="mt-4">
                    <h2 className="text-base">Sprints terminés</h2>
                    <ul className="mt-2 divide-y divide-line">
                      {finished.map((s) => (
                        <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
                          <span className="min-w-0 flex-1 basis-60 [overflow-wrap:anywhere]">
                            <strong className="text-heading">{s.name}</strong>
                            <span className="text-muted">
                              {s.completed_at && ` · terminé le ${formatDay(s.completed_at)}`}
                              {s.report && ` · ${reportText(s.report)}`}
                            </span>
                          </span>
                          <Link to={`/projets/${project.id}/sprints/${s.id}`} className="inline-flex min-h-8 items-center font-semibold text-periwinkle-pressed hover:underline">
                            Voir le rapport<span className="sr-only"> de « {s.name} »</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </Card>
                )}
              </>
            )}
          </>
        ) : !active ? (
          <EmptyState
            icon={Rocket}
            title="Aucun sprint actif"
            description="Préparez un sprint dans le backlog, puis démarrez-le : son tableau s’affichera ici."
            action={
              <div className="flex flex-wrap justify-center gap-3">
                <Button variant="secondary" onClick={() => setView('backlog')}>
                  Voir le backlog
                </Button>
                {!archived && <Button onClick={startAny}>Démarrer un sprint</Button>}
              </div>
            }
          />
        ) : (
          <>
            <SprintSummary
              sprint={active}
              stats={statsOf(active)}
              spent={sprintSpent?.id === active.id ? sprintSpent.minutes : null}
              readOnly={!!archived}
              onEdit={() => setSprintModal({ kind: 'modifier', sprint: active })}
              onComplete={() => setSprintModal({ kind: 'terminer', sprint: active })}
            />
            <div className="mt-4">{toolbar}</div>
            {moveError && (
              <Alert tone="error" className="mb-4">
                {moveError}
              </Alert>
            )}
            <KanbanBoard
              tickets={boardTickets}
              assigneeName={assigneeName}
              readOnly={!!archived}
              fixedHeight
              onMove={(t, s) => void moveTicket(t, s)}
              options={{
                open: openTicket,
                parentOf,
                blockersOf: (t) => blockers.get(t.id) ?? [],
                subtasks: {
                  of: (t) => childrenOf(t.id),
                  isOpen: isUnfolded,
                  onToggle: (t) => setOpened((prev) => new Map(prev).set(t.id, !isUnfolded(t))),
                  onStatus: (t, status) => void applyPatch([t.id], { status }, `Sous-tâche n° ${t.ticket_number} : « ${statusLabel(status)} ».`),
                },
                assign: archived ? undefined : { meId: assigner, members, onAssign: (t, id) => void onAssign(t, id) },
              }}
            />
          </>
        )}
      </div>

      {(sprintModal?.kind === 'demarrer' || sprintModal?.kind === 'modifier') && (
        <SprintFormModal
          sprint={sprintModal.sprint}
          stats={statsOf(sprintModal.sprint)}
          mode={sprintModal.kind}
          onClose={() => setSprintModal(null)}
          onSubmit={async (values) => {
            const { kind, sprint } = sprintModal
            if (kind === 'demarrer') await startSprint(sprint.id, values)
            else await updateSprint(sprint.id, sprint.status === 'actif' ? values : { name: values.name, goal: values.goal })
            await loadSprints()
            setSprintModal(null)
            if (kind === 'demarrer') setView('sprint')
            toast.success(kind === 'demarrer' ? `« ${values.name} » est démarré.` : 'Sprint modifié.')
          }}
        />
      )}
      {sprintModal?.kind === 'terminer' && (
        <CompleteSprintModal
          sprint={sprintModal.sprint}
          stats={statsOf(sprintModal.sprint)}
          sprints={sprints}
          onClose={() => setSprintModal(null)}
          onSubmit={async (target, openReport) => {
            const { sprint } = sprintModal
            await completeSprint(sprint.id, target)
            setSprintModal(null)
            toast.success(`« ${sprint.name} » est terminé.`)
            if (openReport) navigate(`/projets/${project.id}/sprints/${sprint.id}`)
            else {
              await load()
              setView('backlog')
            }
          }}
        />
      )}
      <ConfirmModal
        open={sprintModal?.kind === 'supprimer'}
        title={`Supprimer « ${sprintModal?.sprint.name ?? ''} » ?`}
        confirmLabel="Supprimer le sprint"
        danger
        onClose={() => setSprintModal(null)}
        onConfirm={async () => {
          const sprint = sprintModal!.sprint
          await deleteSprint(sprint.id)
          await load()
          toast.success(`« ${sprint.name} » est supprimé.`)
        }}
      >
        <p>Ses tickets ne sont pas supprimés : ils reviennent dans le backlog.</p>
      </ConfirmModal>

      {creating && (
        <TicketFormModal
          projectId={project.id}
          members={members}
          epics={epics}
          sprints={sprints.filter((s) => s.status !== 'termine')}
          defaultSprintId={view === 'sprint' ? active?.id : undefined}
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
