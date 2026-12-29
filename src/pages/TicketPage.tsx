import { ChevronLeft, ChevronRight, Link2, MessageSquareReply, Pencil, Trash2, UserMinus, UserPlus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { type TicketNavState } from '../lib/ticketContext'
import { Alert, Avatar, ChipGroup, DatePicker, DateText, Button, Card, EmptyState, Input, IssueTypeBadge, Loader, Menu, PriorityBadge, Select, StatusBadge, Tabs, useToast, type TabItem } from '../components/ui'
import { ChildTickets } from '../components/tickets/ChildTickets'
import { LinkedTickets } from '../components/tickets/LinkedTickets'
import { TicketPickerModal } from '../components/tickets/TicketPickerModal'
import { AttachmentsSection } from '../components/tickets/AttachmentsSection'
import { CommentThread, type FeedItem } from '../components/tickets/CommentThread'
import { LogTimePopover } from '../components/tickets/LogTimePopover'
import { TicketHistory } from '../components/tickets/TicketHistory'
import { TicketTimeTab, type TicketTimeRow } from '../components/tickets/TicketTimeTab'
import { TimeProgress } from '../components/tickets/TimeProgress'
import { AiBadge } from '../components/tickets/AiBadge'
import { ConfirmByNumberModal } from '../components/tickets/ConfirmByNumberModal'
import { AiSuggestionCard } from '../components/tickets/AiSuggestionCard'
import { SourceBadge } from '../components/tickets/SourceBadge'
import { TicketFormModal } from '../components/tickets/TicketFormModal'
import { useAuth } from '../auth/AuthProvider'
import { useTicketAttachments } from '../lib/attachments'
import { categoryLabel } from '../lib/ai'
import { notifyAssignment } from '../lib/email'
import { frenchError } from '../lib/errors'
import { formatDay } from '../lib/format'
import { ISSUE_TYPE_CHIPS, POINTS_CHIPS, POINTS_HINT, pointsFromValue, pointsToValue, trashNotice, typeLabel } from '../lib/issueTypes'
import { eventText } from '../lib/ticketFiche'
import { formatHours, formatTotal, parseDuration } from '../lib/timesheet'
import { supabase } from '../lib/supabase'
import { restoreTicket, trashTicket } from '../lib/trash'
import { useTicketRelations } from '../lib/useTicketRelations'
import { useTicketsRealtime } from '../lib/useTicketsRealtime'
import { PRIORITY_SELECT, PROJECT_COLUMNS, STATUS_SELECT, TICKET_COLUMNS, statusLabel } from '../lib/tickets'
import type { IssueType, MemberOption, Project, Ticket, TicketEvent, TicketPriority, TicketStatus } from '../types'

type TabId = 'tout' | 'commentaires' | 'historique' | 'temps'
const MAX_ESTIMATE = 60000

/** Fiche d'un ticket. Les règles d'accès de la base décident qui la voit et qui peut la modifier. */
export function TicketPage() {
  const { ticketNumber, projectId: routeProject } = useParams()
  const location = useLocation()
  const ctx = (location.state as TicketNavState | null) ?? null
  const navigate = useNavigate()
  const toast = useToast()
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'super_admin'

  const [ticket, setTicket] = useState<Ticket | null>(null)
  const [project, setProject] = useState<Project | null>(null)
  const [members, setMembers] = useState<MemberOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [pickingParent, setPickingParent] = useState(false)
  // Brouillon de réponse de l'IA (proposé, validé ou modifié) : pré-remplit la réponse au demandeur.
  const [aiDraft, setAiDraft] = useState<string | null>(null)
  // Onglets, historique, heures et temps prévu (lot C)
  const [tab, setTab] = useState<TabId>('tout')
  const [events, setEvents] = useState<TicketEvent[]>([])
  const [timeRows, setTimeRows] = useState<TicketTimeRow[]>([])
  const [spent, setSpent] = useState(0)
  const [activityError, setActivityError] = useState<string | null>(null)
  const [commentCount, setCommentCount] = useState(0)
  const [replyRequest, setReplyRequest] = useState(0)
  const [estimateText, setEstimateText] = useState('')
  const [estimateError, setEstimateError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const number = Number(ticketNumber)
    if (!Number.isInteger(number)) {
      setTicket(null)
      setLoading(false)
      return
    }
    setError(null)
    const ticketRes = await supabase.from('tickets').select(TICKET_COLUMNS).eq('ticket_number', number).maybeSingle()
    if (ticketRes.error) {
      setError(frenchError(ticketRes.error, 'Impossible de charger ce ticket.'))
      setLoading(false)
      return
    }
    const t = ticketRes.data as unknown as Ticket | null
    setTicket(t)
    if (t) {
      // Un collaborateur ne voit ni le projet ni ses membres : ces requêtes reviennent simplement vides.
      const [projectRes, membersRes] = await Promise.all([
        supabase.from('projects').select(PROJECT_COLUMNS).eq('id', t.project_id).maybeSingle(),
        supabase.from('project_members').select('profile:profiles(id, full_name, email, role)').eq('project_id', t.project_id),
      ])
      setProject((projectRes.data as unknown as Project) ?? null)
      const people = ((membersRes.data ?? []) as unknown as { profile: (MemberOption & { role: string }) | null }[])
        .map((m) => m.profile)
        .filter((p): p is MemberOption & { role: string } => !!p && p.role !== 'collaborateur')
      setMembers(people.sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email)))
    }
    setLoading(false)
  }, [ticketNumber])

  useEffect(() => {
    setLoading(true)
    void load()
  }, [load])

  const isTeam = profile?.role !== 'collaborateur'
  const me = profile?.id ?? null
  const relations = useTicketRelations(ticket, isTeam)
  const ticketId = ticket?.id
  const pieces = useTicketAttachments(ticketId)
  const ticketStamp = ticket?.updated_at

  // Historique, heures et total : lus pour l'équipe seulement (un collaborateur n'y a pas accès).
  const loadActivity = useCallback(async () => {
    if (!ticketId || !isTeam) return
    const [eventsRes, timeRes, spentRes] = await Promise.all([
      supabase.from('ticket_events').select('id, ticket_id, actor_id, actor_name, kind, from_value, to_value, created_at').eq('ticket_id', ticketId).order('created_at', { ascending: true }),
      supabase.from('time_entries').select('id, user_id, work_date, duration_minutes, comment, created_at, profile:profiles(full_name, email)').eq('ticket_id', ticketId).order('work_date', { ascending: false }),
      supabase.rpc('ticket_time_spent', { p_ticket_id: ticketId }),
    ])
    const failure = eventsRes.error ?? timeRes.error ?? spentRes.error
    if (failure) return setActivityError(frenchError(failure, 'Impossible de charger l’historique et les heures de ce ticket.'))
    setActivityError(null)
    setEvents(eventsRes.data as unknown as TicketEvent[])
    type Raw = { id: string; user_id: string; work_date: string; duration_minutes: number; comment: string; profile: { full_name: string; email: string } | null }
    setTimeRows(((timeRes.data ?? []) as unknown as Raw[]).map((r) => ({ id: r.id, user_id: r.user_id, work_date: r.work_date, duration_minutes: r.duration_minutes, comment: r.comment, who: r.user_id === me ? 'Vous' : (r.profile?.full_name?.trim() || r.profile?.email || 'Une personne') })))
    setSpent(Number(spentRes.data ?? 0))
  }, [ticketId, isTeam, me])

  // Se relance à chaque modification du ticket (updated_at change) : l'historique reste à jour.
  useEffect(() => {
    void loadActivity()
  }, [loadActivity, ticketStamp])

  useEffect(() => {
    setEstimateText(ticket?.estimate_minutes ? formatHours(ticket.estimate_minutes) : '')
    setEstimateError(null)
  }, [ticket?.estimate_minutes, ticket?.id])

  // Temps réel : la fiche suit les changements du ticket (ex. l'analyse IA qui se termine).
  useTicketsRealtime(
    `fiche-${ticketNumber}`,
    ticket ? `id=eq.${ticket.id}` : undefined,
    (t) => setTicket(t),
    () => undefined,
    () => void load(),
  )

  // Onglet « Tout » : changements et heures mêlés aux commentaires, par date.
  const feed = useMemo<FeedItem[]>(
    () => [
      ...events.map((e) => ({
        id: `e-${e.id}`,
        at: e.created_at,
        node: (
          <p className="[overflow-wrap:anywhere]">
            <span className="font-semibold text-heading">{e.actor_name ?? 'Système'}</span> · {eventText(e)} <span className="text-xs text-muted">· <DateText value={e.created_at} /></span>
          </p>
        ),
      })),
      ...timeRows.map((r) => ({
        id: `t-${r.id}`,
        at: `${r.work_date}T12:00:00Z`,
        node: (
          <p className="[overflow-wrap:anywhere]">
            <span className="font-semibold text-heading">{r.who}</span> · {formatTotal(r.duration_minutes)} saisies le {formatDay(r.work_date)}
            {r.comment && <span className="text-muted"> — {r.comment}</span>}
          </p>
        ),
      })),
    ],
    [events, timeRows],
  )
  const tabs: TabItem<TabId>[] = [
    { id: 'tout', label: 'Tout' },
    { id: 'commentaires', label: 'Commentaires', count: commentCount },
    { id: 'historique', label: 'Historique', count: events.length },
    { id: 'temps', label: 'Temps', count: timeRows.length },
  ]

  const names = useMemo(() => new Map(members.map((m) => [m.id, m.full_name || m.email])), [members])
  const assigneeName = ticket?.assignee_id ? (names.get(ticket.assignee_id) ?? 'Membre du projet') : null

  const canEdit = !!project && profile?.role !== 'collaborateur' && project.status === 'actif'
  // Pièces jointes : l'équipe sur un projet actif, et un collaborateur sur SES demandes (la base refuse si le projet est archivé).
  const canAttach = canEdit || (!isTeam && !!ticket && ticket.requester_id === me)
  const backTo = profile?.role === 'collaborateur' ? '/mes-demandes' : project ? `/projets/${project.id}` : '/projets'
  // Fil d'Ariane : on retrouve d'où l'on vient (projet, liste des tickets, Mon travail, Mes demandes).
  const inProject = !!routeProject || (ctx?.from ?? '').startsWith('/projets/')
  const crumbs: { label: string; to?: string }[] = (() => {
    const here = { label: `#${ticket?.ticket_number ?? ticketNumber}` }
    if (profile?.role === 'collaborateur') return [{ label: 'Mes demandes', to: '/mes-demandes' }, here]
    if (inProject) {
      const id = routeProject ?? project?.id
      return [{ label: 'Projets', to: '/projets' }, { label: (ctx?.from?.startsWith('/projets/') && ctx.fromLabel) || (project?.name ?? 'Projet'), to: ctx?.from?.startsWith('/projets/') ? ctx.from : id ? `/projets/${id}` : '/projets' }, here]
    }
    return [{ label: ctx?.fromLabel ?? 'Tickets', to: ctx?.from ?? '/tickets' }, here]
  })()
  // Précédent / suivant : l'ordre des tickets de la vue quittée.
  const neighbours = (() => {
    const list = ctx?.numbers
    if (!list || !ticket) return null
    const index = list.indexOf(ticket.ticket_number)
    if (index === -1) return null
    return { index, total: list.length, prev: list[index - 1] ?? null, next: list[index + 1] ?? null }
  })()
  const goTo = (n: number) => navigate(inProject && (routeProject ?? project?.id) ? `/projets/${routeProject ?? project?.id}/tickets/${n}` : `${location.pathname.replace(/\/\d+$/, '')}/${n}`, { state: ctx })
  // Un ticket ouvert depuis celui-ci garde le même contexte (projet ou liste) pour le retour.
  const linkTo = (t: Ticket) => ({ to: inProject ? `/projets/${t.project_id}/tickets/${t.ticket_number}` : `/tickets/${t.ticket_number}`, state: ctx })
  const navButton = 'inline-flex min-h-8 items-center gap-1 rounded-field px-2 text-sm font-semibold text-periwinkle-pressed hover:bg-page disabled:cursor-not-allowed disabled:text-muted disabled:opacity-60'

  // Réponse au demandeur par e-mail : ticket helpdesk avec adresse, personne de l'équipe, projet actif.
  const canEmailRequester = canEdit && ticket?.source === 'helpdesk' && !!ticket.requester_email

  const update = async (values: { status?: TicketStatus; priority?: TicketPriority; assignee_id?: string | null; issue_type?: IssueType; parent_id?: string | null; story_points?: number | null; sprint_id?: string | null; due_date?: string | null; estimate_minutes?: number | null }) => {
    if (!ticket) return
    setSaving(true)
    setActionError(null)
    const { data, error: updateError } = await supabase.from('tickets').update(values).eq('id', ticket.id).select(TICKET_COLUMNS).single()
    setSaving(false)
    if (updateError) return setActionError(frenchError(updateError, 'La modification n’a pas pu être enregistrée.'))
    setTicket(data as unknown as Ticket)
    // Nouvelle personne assignée : e-mail en arrière-plan (la notification dans l'application est créée par la base).
    if (values.assignee_id) void notifyAssignment(ticket.id)
  }

  // Changer de type garde toujours une hiérarchie valable : une sous-tâche demande un parent, une Epic n'en a pas.
  const changeType = (next: IssueType) => {
    if (!ticket) return
    if (next === 'sous_tache') return setPickingParent(true)
    void update({ issue_type: next, ...(next === 'epic' || ticket.issue_type === 'sous_tache' ? { parent_id: null } : {}) })
  }
  const pickParent = async (parent: Ticket) => {
    if (!ticket) return
    const { data, error: parentError } = await supabase.from('tickets').update({ issue_type: 'sous_tache', parent_id: parent.id }).eq('id', ticket.id).select(TICKET_COLUMNS).single()
    if (parentError) throw new Error(frenchError(parentError, 'Le rattachement n’a pas pu être enregistré. Réessayez.'))
    setActionError(null)
    setTicket(data as unknown as Ticket)
    toast.success(`Rattaché au ticket n° ${parent.ticket_number}.`)
  }
  const createChild = async (title: string) => {
    if (!ticket) return
    const { data, error: childError } = await supabase
      .from('tickets')
      .insert({ project_id: ticket.project_id, title, parent_id: ticket.id, issue_type: ticket.issue_type === 'epic' ? 'tache' : 'sous_tache' })
      .select(TICKET_COLUMNS)
      .single()
    if (childError) throw new Error(frenchError(childError, 'Le ticket n’a pas pu être créé. Réessayez.'))
    toast.success(`Ticket n° ${(data as unknown as Ticket).ticket_number} créé.`)
    await relations.reload()
  }
  const setChildStatus = async (child: Ticket, status: TicketStatus, isUndo = false) => {
    const { error: childError } = await supabase.from('tickets').update({ status }).eq('id', child.id)
    if (childError) return void toast.error(frenchError(childError, 'Le statut n’a pas pu être enregistré. Réessayez.'))
    void relations.reload()
    const text = `Ticket n° ${child.ticket_number} : « ${statusLabel(status)} ».`
    if (isUndo) toast.info(text)
    else toast.success(text, { action: { label: 'Annuler', onClick: () => void setChildStatus(child, child.status, true) } })
  }

  const commitEstimate = async () => {
    if (!ticket) return
    const parsed = parseDuration(estimateText, MAX_ESTIMATE)
    if (parsed.error !== undefined) return setEstimateError(parsed.error)
    const next = parsed.minutes === 0 ? null : parsed.minutes
    setEstimateError(null)
    if (next === ticket.estimate_minutes) return setEstimateText(next ? formatHours(next) : '')
    await update({ estimate_minutes: next })
  }

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      toast.success('Lien du ticket copié.')
    } catch {
      toast.error('Le lien n’a pas pu être copié. Copiez-le depuis la barre d’adresse.')
    }
  }

  const remove = async () => {
    if (!ticket) return
    await trashTicket(ticket.id)
    navigate(ctx?.from ?? backTo, { replace: true })
    toast.success(`Ticket n° ${ticket.ticket_number} supprimé. Il reste 30 jours dans la corbeille.`, {
      action: {
        label: 'Annuler',
        onClick: () => {
          restoreTicket(ticket.id)
            .then(() => toast.info(`Ticket n° ${ticket.ticket_number} restauré.`))
            .catch((e: unknown) => toast.error(e instanceof Error ? e.message : 'La restauration a échoué.'))
        },
      },
    })
  }

  if (loading) return <Loader label="Chargement du ticket…" />
  if (error) {
    return (
      <div className="space-y-4">
        <Alert tone="error">{error}</Alert>
        <Button variant="secondary" onClick={() => { setLoading(true); void load() }}>
          Réessayer
        </Button>
      </div>
    )
  }
  if (!ticket) {
    return (
      <EmptyState
        title="Ticket introuvable"
        description="Ce ticket n’existe pas, ou vous n’avez pas le droit de le consulter."
        action={
          <Link to={profile?.role === 'collaborateur' ? '/mes-demandes' : '/projets'} className="font-semibold text-periwinkle-pressed underline">
            Retour
          </Link>
        }
      />
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Fil d’Ariane">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted">
            {crumbs.map((c, i) => (
              <li key={c.label} className="flex items-center gap-1.5">
                {i > 0 && <ChevronRight className="size-3.5" aria-hidden="true" />}
                {c.to ? (
                  <Link to={c.to} className="font-semibold text-periwinkle-pressed hover:underline">
                    {c.label}
                  </Link>
                ) : (
                  <span aria-current="page" className="font-semibold text-heading">
                    {c.label}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </nav>
        {neighbours && (
          <div className="flex items-center gap-1" role="group" aria-label="Parcourir les tickets de cette vue">
            <button type="button" disabled={!neighbours.prev} onClick={() => neighbours.prev && goTo(neighbours.prev)} aria-label="Ticket précédent" className={`${navButton}`}>
              <ChevronLeft className="size-4" aria-hidden="true" />
              Précédent
            </button>
            <span className="px-2 text-xs text-muted tabular-nums">
              {neighbours.index + 1} / {neighbours.total}
              {ctx?.scope && ` ${ctx.scope}`}
            </span>
            <button type="button" disabled={!neighbours.next} onClick={() => neighbours.next && goTo(neighbours.next)} aria-label="Ticket suivant" className={`${navButton}`}>
              Suivant
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {actionError && <Alert tone="error">{actionError}</Alert>}
      {project?.status === 'archive' && <Alert tone="warning">Ce projet est archivé : le ticket est en lecture seule.</Alert>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-6">
          <Card>
            {relations.ancestors.length > 0 && (
              <nav aria-label="Tickets parents" className="mb-3">
                <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  {relations.ancestors.map((t) => {
                    const link = linkTo(t)
                    return (
                      <li key={t.id} className="flex min-w-0 items-center gap-2">
                        <IssueTypeBadge type={t.issue_type} />
                        <Link to={link.to} state={link.state} className="min-w-0 font-semibold text-periwinkle-pressed [overflow-wrap:anywhere] hover:underline">
                          #{t.ticket_number} · {t.title}
                        </Link>
                        <ChevronRight className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                      </li>
                    )
                  })}
                  <li className="font-semibold text-heading">#{ticket.ticket_number}</li>
                </ol>
              </nav>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <IssueTypeBadge type={ticket.issue_type} />
              <span className="text-sm font-semibold text-muted">#{ticket.ticket_number}</span>
              <SourceBadge source={ticket.source} />
              <StatusBadge status={ticket.status} />
              <PriorityBadge priority={ticket.priority} />
              <AiBadge status={ticket.ai_status} />
            </div>
            <h1 className="mt-2 text-2xl [overflow-wrap:anywhere] sm:text-3xl">{ticket.title}</h1>
            {isTeam && (
              <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="Actions du ticket">
                {canEdit && me && members.some((m) => m.id === me) && ticket.assignee_id !== me && (
                  <Button variant="secondary" disabled={saving} onClick={() => void update({ assignee_id: me })}>
                    <UserPlus className="h-4 w-4" aria-hidden="true" />
                    M’assigner
                  </Button>
                )}
                {canEdit && me && ticket.assignee_id === me && (
                  <Button variant="secondary" disabled={saving} onClick={() => void update({ assignee_id: null })}>
                    <UserMinus className="h-4 w-4" aria-hidden="true" />
                    Me retirer
                  </Button>
                )}
                {canEmailRequester && (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setTab((t) => (t === 'commentaires' ? t : 'tout'))
                      setReplyRequest((n) => n + 1)
                    }}
                  >
                    <MessageSquareReply className="h-4 w-4" aria-hidden="true" />
                    Répondre au demandeur
                  </Button>
                )}
                {canEdit && project && <LogTimePopover ticketId={ticket.id} projectId={project.id} ticketNumber={ticket.ticket_number} onLogged={() => void loadActivity()} />}
                {canEdit && (
                  <Button variant="secondary" onClick={() => setEditing(true)}>
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    Modifier
                  </Button>
                )}
                <Menu
                  label="Autres actions du ticket"
                  align="end"
                  items={[
                    { label: 'Copier le lien', icon: <Link2 className="size-4" aria-hidden="true" />, onSelect: () => void copyLink() },
                    ...(canEdit || isAdmin ? [{ label: 'Supprimer…', icon: <Trash2 className="size-4" aria-hidden="true" />, danger: true, onSelect: () => setDeleting(true) }] : []),
                  ]}
                />
              </div>
            )}
            <h2 className="sr-only">Description</h2>
            {ticket.description ? (
              <p className="mt-4 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{ticket.description}</p>
            ) : (
              <p className="mt-4 text-sm text-muted">Aucune description.</p>
            )}
          </Card>
          {isTeam && relations.error && <Alert tone="error">{relations.error}</Alert>}
          {isTeam && ticket.issue_type !== 'sous_tache' && (
            <ChildTickets
              key={`enfants-${ticket.id}`}
              parent={ticket}
              items={relations.children}
              canEdit={canEdit}
              assigneeName={(id) => (id ? (names.get(id) ?? 'Membre du projet') : null)}
              linkTo={linkTo}
              onStatus={(t, status) => void setChildStatus(t, status)}
              onCreate={createChild}
            />
          )}
          {isTeam && (
            <LinkedTickets
              key={`liens-${ticket.id}`}
              ticket={ticket}
              links={relations.links}
              canEdit={canEdit}
              projectName={(id) => relations.projectNames.get(id) ?? null}
              linkTo={linkTo}
              onChanged={() => void relations.reload()}
            />
          )}
          <AttachmentsSection
            key={`pieces-${ticket.id}`}
            ticketId={ticket.id}
            items={pieces.items}
            loading={pieces.loading}
            error={pieces.error}
            canAdd={canAttach}
            visibleToRequester={isTeam && !!ticket.requester_id}
            onChanged={pieces.reload}
          />
          {profile?.role !== 'collaborateur' && ticket.source === 'helpdesk' && (
            <AiSuggestionCard ticket={ticket} canAct={canEdit} onChanged={() => void load()} onDraft={setAiDraft} />
          )}
          {isTeam ? (
            <div className="space-y-4">
              <div className="max-w-full overflow-x-auto">
                <Tabs tabs={tabs} value={tab} onChange={setTab} label="Activité du ticket" idPrefix="fiche" />
              </div>
              {activityError && <Alert tone="error">{activityError}</Alert>}
              <div role="tabpanel" id={`fiche-panel-${tab}`} aria-labelledby={`fiche-${tab}`} className="space-y-4">
                <div hidden={tab === 'historique' || tab === 'temps'}>
                  <CommentThread
                    ticketId={ticket.id}
                    ticketNumber={ticket.ticket_number}
                    canEmailRequester={canEmailRequester}
                    isTeam
                    requesterHasAccount={!!ticket.requester_id}
                    canAttach={canAttach}
                    attachments={pieces.items}
                    onAttachmentsChanged={pieces.reload}
                    requesterEmail={ticket.requester_email}
                    requesterName={ticket.requester_name}
                    aiDraft={aiDraft}
                    view={tab === 'tout' ? 'all' : 'comments'}
                    extra={feed}
                    replyRequest={replyRequest}
                    onCount={setCommentCount}
                  />
                </div>
                {tab === 'historique' && <TicketHistory events={events} />}
                {tab === 'temps' && <TicketTimeTab rows={timeRows} total={spent} isAdmin={isAdmin} />}
              </div>
            </div>
          ) : (
            <CommentThread
              ticketId={ticket.id}
              ticketNumber={ticket.ticket_number}
              canEmailRequester={false}
              isTeam={false}
              requesterHasAccount={false}
              canAttach={canAttach}
              attachments={pieces.items}
              onAttachmentsChanged={pieces.reload}
              requesterEmail={ticket.requester_email}
              requesterName={ticket.requester_name}
              aiDraft={null}
            />
          )}
        </div>

        <aside aria-label="Informations du ticket" className="space-y-4">
          <Card>
            <div className="space-y-4">
              {canEdit ? (
                <ChipGroup label="Type" options={ISSUE_TYPE_CHIPS} value={ticket.issue_type} disabled={saving} onChange={(v) => changeType(v as IssueType)} />
              ) : (
                <div>
                  <p className="text-sm font-semibold text-heading">Type</p>
                  <p className="mt-1 text-sm">{typeLabel(ticket.issue_type)}</p>
                </div>
              )}
              {isTeam && ticket.issue_type !== 'epic' &&
                (canEdit ? (
                  <ChipGroup
                    label="Story points"
                    square
                    options={POINTS_CHIPS}
                    value={pointsToValue(ticket.story_points)}
                    disabled={saving}
                    onChange={(v) => void update({ story_points: pointsFromValue(v) })}
                    hint={POINTS_HINT}
                  />
                ) : (
                  <div>
                    <p className="text-sm font-semibold text-heading">Story points</p>
                    <p className="mt-1 text-sm">{ticket.story_points ?? 'À estimer'}</p>
                  </div>
                ))}
            </div>
          </Card>
          <Card>
            <div className="space-y-4">
              <Select label="Statut" value={ticket.status} options={STATUS_SELECT} disabled={!canEdit || saving} onChange={(v) => void update({ status: v as TicketStatus })} />
              <Select label="Priorité" value={ticket.priority} options={PRIORITY_SELECT} disabled={!canEdit || saving} onChange={(v) => void update({ priority: v as TicketPriority })} />
              {canEdit ? (
                <Select
                  label="Assigné à"
                  value={ticket.assignee_id ?? ''}
                  disabled={saving}
                  onChange={(v) => void update({ assignee_id: v || null })}
                  options={[
                    { value: '', label: 'Non assigné' },
                    ...(ticket.assignee_id && !names.has(ticket.assignee_id) ? [{ value: ticket.assignee_id, label: 'Membre du projet' }] : []),
                    ...members.map((m) => ({ value: m.id, label: m.full_name || m.email })),
                  ]}
                />
              ) : (
                <div>
                  <p className="text-sm font-semibold text-heading">Assigné à</p>
                  <p className="mt-1 flex items-center gap-2 text-sm">
                    {assigneeName ? (
                      <>
                        <Avatar name={assigneeName} /> {assigneeName}
                      </>
                    ) : (
                      'Non assigné'
                    )}
                  </p>
                </div>
              )}
              {canEdit && ticket.issue_type === 'sous_tache' && (
                <div>
                  <p className="text-sm font-semibold text-heading">Ticket parent</p>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="min-w-0 [overflow-wrap:anywhere]">{relations.ancestors.length > 0 ? `#${relations.ancestors[relations.ancestors.length - 1].ticket_number}` : '…'}</span>
                    <Button variant="secondary" size="sm" disabled={saving} onClick={() => setPickingParent(true)}>
                      Changer
                      <span className="sr-only"> le ticket parent</span>
                    </Button>
                  </div>
                </div>
              )}
              {canEdit && ticket.issue_type !== 'sous_tache' && ticket.issue_type !== 'epic' && (relations.epics.length > 0 || ticket.parent_id) && (
                <Select
                  label="Epic"
                  value={ticket.parent_id ?? ''}
                  disabled={saving}
                  onChange={(v) => void update({ parent_id: v || null })}
                  options={[{ value: '', label: 'Aucune' }, ...relations.epics.map((e) => ({ value: e.id, label: e.title }))]}
                />
              )}
              {isTeam && ticket.issue_type !== 'epic' &&
                (canEdit && ticket.issue_type !== 'sous_tache' ? (
                  <Select
                    label="Sprint"
                    value={ticket.sprint_id ?? ''}
                    disabled={saving}
                    onChange={(v) => void update({ sprint_id: v || null })}
                    options={[{ value: '', label: 'Backlog' }, ...relations.sprints.filter((s) => s.status !== 'termine' || s.id === ticket.sprint_id).map((s) => ({ value: s.id, label: s.status === 'termine' ? `${s.name} (terminé)` : s.name }))]}
                  />
                ) : (
                  <div>
                    <p className="text-sm font-semibold text-heading">Sprint</p>
                    <p className="mt-1 text-sm">{relations.sprints.find((s) => s.id === ticket.sprint_id)?.name ?? 'Backlog'}</p>
                    {canEdit && <p className="text-xs text-muted">Une sous-tâche suit son ticket parent.</p>}
                  </div>
                ))}
              {canEdit ? (
                <DatePicker
                  label="Échéance"
                  value={ticket.due_date ?? ''}
                  disabled={saving}
                  clearable
                  placeholder="Aucune"
                  onChange={(v) => void update({ due_date: v || null })}
                  hint={ticket.due_date && ticket.status !== 'fait' && ticket.due_date < new Date().toISOString().slice(0, 10) ? 'Échéance dépassée' : undefined}
                />
              ) : (
                <div>
                  <p className="text-sm font-semibold text-heading">Échéance</p>
                  <p className="mt-1 text-sm">{ticket.due_date ? formatDay(ticket.due_date) : 'Aucune'}</p>
                </div>
              )}
              {isTeam &&
                (canEdit ? (
                  <Input
                    label="Temps prévu (heures)"
                    value={estimateText}
                    disabled={saving}
                    placeholder="8, 1,5 ou 1h30"
                    inputMode="decimal"
                    autoComplete="off"
                    onChange={(e) => setEstimateText(e.target.value)}
                    onBlur={() => void commitEstimate()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        void commitEstimate()
                      }
                    }}
                    error={estimateError ?? undefined}
                  />
                ) : (
                  <div>
                    <p className="text-sm font-semibold text-heading">Temps prévu</p>
                    <p className="mt-1 text-sm">{ticket.estimate_minutes ? formatTotal(ticket.estimate_minutes) : 'Non estimé'}</p>
                  </div>
                ))}
            </div>
          </Card>

          {isTeam && (
            <Card>
              <TimeProgress spent={spent} estimate={ticket.estimate_minutes} />
            </Card>
          )}

          <Card>
            <dl className="space-y-3 text-sm">
              {ticket.source === 'helpdesk' && (ticket.requester_name || ticket.requester_email) && (
                <div>
                  <dt className="font-semibold text-heading">Demandeur</dt>
                  <dd className="mt-0.5 [overflow-wrap:anywhere]">
                    {ticket.requester_name}
                    {ticket.requester_email && <span className="block text-muted">{ticket.requester_email}</span>}
                  </dd>
                </div>
              )}
              {ticket.category && (
                <div>
                  <dt className="font-semibold text-heading">Catégorie</dt>
                  <dd className="mt-0.5">{categoryLabel(ticket.category)}</dd>
                </div>
              )}
              <div>
                <dt className="font-semibold text-heading">Créé le</dt>
                <dd className="mt-0.5"><DateText value={ticket.created_at} /></dd>
              </div>
              <div>
                <dt className="font-semibold text-heading">Dernière modification</dt>
                <dd className="mt-0.5"><DateText value={ticket.updated_at} /></dd>
              </div>
              {ticket.resolved_at && (
                <div>
                  <dt className="font-semibold text-heading">Résolu le</dt>
                  <dd className="mt-0.5"><DateText value={ticket.resolved_at} /></dd>
                </div>
              )}
            </dl>
          </Card>
        </aside>
      </div>

      {editing && project && (
        <TicketFormModal
          projectId={project.id}
          ticket={ticket}
          members={members}
          onClose={() => setEditing(false)}
          onSaved={(t) => {
            setTicket(t)
            setEditing(false)
          }}
        />
      )}
      {pickingParent && (
        <TicketPickerModal
          title={`Choisir le ticket parent du n° ${ticket.ticket_number}`}
          projectId={ticket.project_id}
          types={['story', 'tache', 'bug']}
          excludeIds={[ticket.id, ...(ticket.parent_id ? [ticket.parent_id] : [])]}
          onPick={pickParent}
          onClose={() => setPickingParent(false)}
        />
      )}
      <ConfirmByNumberModal open={deleting} ticketNumber={ticket.ticket_number} title={`Supprimer le ticket n° ${ticket.ticket_number} ?`} confirmLabel="Supprimer" onConfirm={remove} onClose={() => setDeleting(false)}>
        <p className="[overflow-wrap:anywhere]"><strong>{ticket.title}</strong></p>
        <p className="mt-2">Le ticket ira dans la corbeille : vous pourrez le restaurer pendant 30 jours. {trashNotice(ticket.issue_type, relations.children.length)}</p>
      </ConfirmByNumberModal>
    </div>
  )
}
