import { Activity, AlertTriangle, Clock, OctagonAlert, Play, Plus, RotateCcw, UserPlus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { KanbanBoard } from '../components/tickets/KanbanBoard'
import { MyWorkList } from '../components/mywork/MyWorkList'
import { WeekHours } from '../components/mywork/WeekHours'
import { DateText, Button, buttonClass, Card, EmptyState, ErrorState, Modal, PageHeader, Select, Skeleton, STATUS_CONFIG, StatCard, Tabs } from '../components/ui'
import { frenchError } from '../lib/errors'
import { plural } from '../lib/format'
import { supabase } from '../lib/supabase'
import { COLUMN_LIMIT, firstName, helpSentence, todayLabel, WEEKLY_TARGET_MINUTES } from '../lib/mywork'
import { compareWork, PROJECT_COLUMNS, TICKET_COLUMNS } from '../lib/tickets'
import { usePersisted } from '../lib/usePersisted'
import { assignTicket } from '../lib/assign'
import type { TicketNavState } from '../lib/ticketContext'
import { formatHours, startOfWeek, sumMinutes, toISODate, weekDates } from '../lib/timesheet'
import { useRealtimeRefresh } from '../lib/useRealtimeRefresh'
import type { Project, Ticket, TicketStatus } from '../types'
import { useToast } from '../components/ui'

/** Les tickets terminés restent visibles dans le Kanban pendant 14 jours. */
const DONE_VISIBLE_DAYS = 14
/** Nombre de demandes affichées dans « À traiter » (les suivantes sont derrière « Voir les tickets »). */
const TRIAGE_VISIBLE = 5


/** « Mon travail » : la page d'arrivée de l'équipe — mes tickets, les demandes à traiter, mes heures de la semaine. */
export function MyWorkPage() {
  const { profile } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const me = profile?.id ?? ''

  const [mine, setMine] = useState<Ticket[]>([])
  const [triage, setTriage] = useState<Ticket[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [minutesByDate, setMinutesByDate] = useState<Map<string, number>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [choosingProject, setChoosingProject] = useState(false)
  const [newTicketProject, setNewTicketProject] = useState('')
  const [spent, setSpent] = useState<Map<string, number>>(new Map())
  // Choix mémorisés par personne : Kanban ou Liste, colonne « Fait » dépliée ou non (repliée par défaut).
  const [mode, setMode] = usePersisted<'kanban' | 'liste'>(`kboard:vue-travail:${me}`, 'kanban', ['kanban', 'liste'])
  const [doneState, setDoneState] = usePersisted<'replie' | 'ouvert'>(`kboard:travail-fait:${me}`, 'replie', ['replie', 'ouvert'])
  const doneOpen = doneState === 'ouvert'

  const today = new Date()
  const week = useMemo(() => weekDates(startOfWeek(new Date())), [])
  const todayIso = toISODate(today)

  const load = useCallback(
    async (silent = false) => {
      if (!me) return
      if (!silent) setError(null)
      const since = new Date(Date.now() - DONE_VISIBLE_DAYS * 86_400_000).toISOString()
      const [mineRes, triageRes, projectsRes, hoursRes] = await Promise.all([
        supabase
          .from('tickets')
          .select(TICKET_COLUMNS)
          .eq('assignee_id', me)
          .neq('issue_type', 'epic')
          .or(`status.neq.fait,resolved_at.gte.${since}`)
          .order('updated_at', { ascending: false })
          .limit(300),
        supabase
          .from('tickets')
          .select(TICKET_COLUMNS)
          .eq('source', 'helpdesk')
          .neq('issue_type', 'epic')
          .is('assignee_id', null)
          .neq('status', 'fait')
          .order('created_at', { ascending: true })
          .limit(100),
        supabase.from('projects').select(PROJECT_COLUMNS).eq('status', 'actif').order('name'),
        supabase.from('time_entries').select('work_date, duration_minutes').eq('user_id', me).gte('work_date', week[0]).lte('work_date', week[6]),
      ])
      const err = mineRes.error ?? triageRes.error ?? projectsRes.error ?? hoursRes.error
      if (err) {
        if (!silent) setError(frenchError(err, 'Impossible de charger votre page.'))
      } else {
        setMine(mineRes.data as unknown as Ticket[])
        setTriage(triageRes.data as unknown as Ticket[])
        setProjects(projectsRes.data as unknown as Project[])
        const byDate = new Map<string, number>()
        for (const row of hoursRes.data as { work_date: string; duration_minutes: number }[]) {
          byDate.set(row.work_date, (byDate.get(row.work_date) ?? 0) + row.duration_minutes)
        }
        setMinutesByDate(byDate)
        setError(null)
        // Le temps passé est un confort d'affichage : un échec n'empêche pas la page de s'afficher.
        const projectIds = [...new Set((mineRes.data as unknown as Ticket[]).map((t) => t.project_id))]
        void Promise.all(projectIds.map((id) => supabase.rpc('project_time_spent', { p_project_id: id }))).then((results) => {
          const total = new Map<string, number>()
          for (const r of results) for (const row of (r.data ?? []) as { ticket_id: string; minutes: number }[]) total.set(row.ticket_id, row.minutes)
          setSpent(total)
        })
      }
      setLoading(false)
    },
    [me, week],
  )

  useEffect(() => {
    void load()
  }, [load])

  // Temps réel : une demande qui arrive, un ticket qui change ou des heures saisies mettent la page à jour.
  useRealtimeRefresh('mon-travail', ['tickets', 'time_entries'], () => void load(true))

  const projectName = useMemo(() => new Map(projects.map((p) => [p.id, p.name])), [projects])
  // Les tickets d'un projet archivé (ou invisible) sont en lecture seule : on ne les affiche pas ici.
  const myTickets = useMemo(() => mine.filter((t) => projectName.has(t.project_id)), [mine, projectName])
  const toTriage = useMemo(() => triage.filter((t) => projectName.has(t.project_id)), [triage, projectName])

  const counts = useMemo(
    () => ({
      urgent: myTickets.filter((t) => t.priority === 'urgente' && t.status !== 'fait').length,
      inProgress: myTickets.filter((t) => t.status === 'en_cours').length,
      blocked: myTickets.filter((t) => t.status === 'bloque').length,
      todo: myTickets.filter((t) => t.status === 'a_faire').length,
    }),
    [myTickets],
  )

  const weeklyTarget = profile?.weekly_target_minutes ?? WEEKLY_TARGET_MINUTES
  const weekMinutes = sumMinutes(week.map((d) => ({ duration_minutes: minutesByDate.get(d) ?? 0 })))
  const percent = Math.min(100, Math.round((weekMinutes / weeklyTarget) * 100))
  const days = week.slice(0, 5).map((date) => ({ date, minutes: minutesByDate.get(date) ?? 0 }))
  const weekendMinutes = (minutesByDate.get(week[5]) ?? 0) + (minutesByDate.get(week[6]) ?? 0)

  /* ------------------------------ Actions (optimistes) ------------------------------ */

  const move = async (ticket: Ticket, status: TicketStatus, isUndo = false) => {
    const previous = ticket.status
    setMine((list) => list.map((t) => (t.id === ticket.id ? { ...t, status } : t)))
    const { data, error: updateError } = await supabase.from('tickets').update({ status }).eq('id', ticket.id).select(TICKET_COLUMNS).single()
    if (updateError) {
      setMine((list) => list.map((t) => (t.id === ticket.id ? { ...t, status: previous } : t)))
      toast.error(frenchError(updateError, 'Le ticket n’a pas pu être déplacé. Réessayez.'))
      return
    }
    const saved = data as unknown as Ticket
    setMine((list) => list.map((t) => (t.id === ticket.id ? saved : t)))
    if (isUndo) toast.info(`Modification annulée : le ticket n° ${ticket.ticket_number} est de nouveau « ${STATUS_CONFIG[status].label} ».`)
    else {
      toast.success(`Ticket n° ${ticket.ticket_number} : « ${STATUS_CONFIG[status].label} ».`, {
        action: { label: 'Annuler', onClick: () => void move(saved, previous, true) },
      })
    }
  }

  // Ouverte depuis « Mon travail », la fiche d'un ticket garde cette entrée du menu en surbrillance et y ramène.
  const openState: TicketNavState = { from: '/mon-travail', fromLabel: 'Mon travail', menu: '/mon-travail', numbers: myTickets.map((t) => t.ticket_number) }
  const openTicket = (t: Ticket) => ({ to: `/tickets/${t.ticket_number}`, state: openState })

  // « Me retirer » sur une carte : le ticket quitte ma liste (et revient dans « À traiter » s'il vient du helpdesk).
  const unassign = async (ticket: Ticket) => {
    setMine((list) => list.filter((t) => t.id !== ticket.id))
    try {
      await assignTicket(ticket, null, me)
    } catch (e) {
      setMine((list) => [ticket, ...list])
      toast.error(e instanceof Error ? e.message : 'L’assignation n’a pas pu être enregistrée. Réessayez.')
      return
    }
    toast.success(`Ticket n° ${ticket.ticket_number} : assignation retirée.`, {
      action: {
        label: 'Annuler',
        onClick: () => {
          setMine((list) => [ticket, ...list])
          void assignTicket(ticket, me, me).catch(() => {
            toast.error('L’annulation n’a pas pu être enregistrée : rechargez la page.')
            void load(true)
          })
        },
      },
    })
  }

  const assignToMe = async (ticket: Ticket) => {
    setTriage((list) => list.filter((t) => t.id !== ticket.id))
    setMine((list) => [{ ...ticket, assignee_id: me }, ...list])
    const { error: updateError } = await supabase.from('tickets').update({ assignee_id: me }).eq('id', ticket.id)
    if (updateError) {
      setMine((list) => list.filter((t) => t.id !== ticket.id))
      setTriage((list) => [ticket, ...list])
      toast.error(frenchError(updateError, 'L’assignation n’a pas pu être enregistrée. Réessayez.'))
      return
    }
    toast.success(`Le ticket n° ${ticket.ticket_number} vous est assigné.`, {
      action: {
        label: 'Annuler',
        onClick: () => {
          setMine((list) => list.filter((t) => t.id !== ticket.id))
          setTriage((list) => [ticket, ...list])
          void supabase.from('tickets').update({ assignee_id: null }).eq('id', ticket.id).then(({ error: undoError }) => {
            if (undoError) {
              toast.error('L’annulation n’a pas pu être enregistrée : rechargez la page.')
              void load(true)
            }
          })
        },
      },
    })
  }

  const startNewTicket = () => {
    if (projects.length === 1) navigate(`/projets/${projects[0].id}?nouveau=1`)
    else {
      setNewTicketProject(projects[0]?.id ?? '')
      setChoosingProject(true)
    }
  }

  /* --------------------------------- Affichage --------------------------------- */

  const cardAction = (t: Ticket) => {
    switch (t.status) {
      case 'a_faire':
        return (
          <Button variant="secondary" size="sm" onClick={() => void move(t, 'en_cours')}>
            <Play className="h-4 w-4" aria-hidden="true" />
            Démarrer
            <span className="sr-only"> le ticket {t.ticket_number}</span>
          </Button>
        )
      case 'en_cours':
        return (
          <Link to="/feuille-de-temps" className={buttonClass('secondary', 'sm')}>
            <Clock className="h-4 w-4" aria-hidden="true" />
            Saisir
            <span className="sr-only"> mes heures sur le ticket {t.ticket_number}</span>
          </Link>
        )
      case 'bloque':
        return (
          <Link to={`/tickets/${t.ticket_number}`} state={openState} className={buttonClass('secondary', 'sm')}>
            Ouvrir
            <span className="sr-only"> le ticket {t.ticket_number}</span>
          </Link>
        )
      case 'fait':
        return (
          <Button variant="ghost" size="sm" onClick={() => void move(t, 'en_cours')}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Rouvrir
            <span className="sr-only"> le ticket {t.ticket_number}</span>
          </Button>
        )
    }
  }

  const header = (
    <PageHeader
      eyebrow={todayLabel(today)}
      title={`Bonjour ${firstName(profile?.full_name, profile?.email ?? '')}`}
      description={loading || error ? undefined : helpSentence({ ...counts, toTriage: toTriage.length })}
      actions={
        <>
          <Link to="/feuille-de-temps" className={buttonClass('secondary')}>
            <Clock className="h-4 w-4" aria-hidden="true" />
            Saisir du temps
          </Link>
          <Button onClick={startNewTicket} disabled={loading || !!error || projects.length === 0}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nouveau ticket
          </Button>
        </>
      }
    />
  )

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        {header}
        <div role="status" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <span className="sr-only">Chargement de votre page…</span>
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-36 rounded-card" />
          ))}
        </div>
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <Skeleton className="h-96 rounded-card" />
          <Skeleton className="h-96 rounded-card" />
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="space-y-6">
        {header}
        <ErrorState message={error} onRetry={() => { setLoading(true); void load() }} />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {header}

      <section aria-label="Mes indicateurs" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={AlertTriangle}
          label="Urgents ouverts"
          value={String(counts.urgent)}
          hint={counts.urgent === 0 ? 'Aucun ticket urgent qui vous est assigné' : `${plural(counts.urgent, 'ticket urgent assigné', 'tickets urgents assignés')} à vous`}
          to="/tickets?assigne=moi&priorite=urgente&type=hors_epic"
        />
        <StatCard
          icon={Activity}
          label="En cours"
          value={String(counts.inProgress)}
          hint={counts.inProgress === 0 ? 'Rien en cours pour le moment' : `${plural(counts.inProgress, 'ticket en cours', 'tickets en cours')}`}
          to="/tickets?assigne=moi&statut=en_cours&type=hors_epic"
        />
        <StatCard
          icon={OctagonAlert}
          label="Bloqués"
          value={String(counts.blocked)}
          hint={counts.blocked === 0 ? 'Aucun ticket bloqué' : `${plural(counts.blocked, 'ticket bloqué', 'tickets bloqués')} : demandez de l’aide`}
          tone={counts.blocked > 0 ? 'danger' : 'default'}
          to="/tickets?assigne=moi&statut=bloque&type=hors_epic"
        />
        <StatCard
          icon={Clock}
          label="Heures saisies cette semaine"
          value={`${formatHours(weekMinutes)} h`}
          hint={`sur ${formatHours(weeklyTarget)} h (${percent} %)`}
          to="/feuille-de-temps"
        >
          <div
            role="progressbar"
            aria-label="Heures saisies cette semaine, sur l’objectif de la semaine"
            aria-valuemin={0}
            aria-valuemax={weeklyTarget / 60}
            aria-valuenow={Math.round((weekMinutes / 60) * 100) / 100}
            aria-valuetext={`${formatHours(weekMinutes)} heures sur ${formatHours(weeklyTarget)}`}
            className="mt-3 h-2 overflow-hidden rounded-full bg-divider"
          >
            <div className="h-full rounded-full bg-action" style={{ width: `${percent}%` }} />
          </div>
        </StatCard>
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-labelledby="mes-tickets" className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h2 id="mes-tickets" className="text-lg">
              Mes tickets
            </h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Link to="/tickets?assigne=moi" className="text-sm font-semibold text-periwinkle-pressed hover:underline">
                Voir tous mes tickets
              </Link>
              <Tabs
                tabs={[
                  { id: 'kanban', label: 'Kanban' },
                  { id: 'liste', label: 'Liste' },
                ]}
                value={mode}
                onChange={setMode}
                label="Affichage de mes tickets"
                idPrefix="vue-travail"
              />
            </div>
          </div>
          {myTickets.length === 0 ? (
            <Card>
              <EmptyState
                title="Aucun ticket ne vous est assigné"
                description="Prenez une demande dans « À traiter », ou ouvrez un projet pour choisir un ticket."
                action={
                  <Link to="/projets" className={buttonClass('secondary')}>
                    Voir les projets
                  </Link>
                }
              />
            </Card>
          ) : (
            <div id={`vue-travail-panel-${mode}`} role="tabpanel" aria-labelledby={`vue-travail-${mode}`} className="@container">
              {mode === 'kanban' ? (
                <KanbanBoard
                  tickets={myTickets}
                  assigneeName={(id) => (id && id === me ? profile?.full_name || profile?.email || null : null)}
                  readOnly={false}
                  onMove={(t, status) => void move(t, status)}
                  options={{
                    compact: true,
                    timeSpent: (t) => (spent.size === 0 ? null : (spent.get(t.id) ?? 0)),
                    projectName: (t) => projectName.get(t.project_id) ?? null,
                    action: cardAction,
                    showAssignee: false,
                    open: openTicket,
                    assign: { meId: me, members: [], onAssign: (t, id) => { if (id === null) void unassign(t) } },
                  }}
                  columnsClassName="grid-cols-1 @lg:grid-cols-2 @4xl:grid-cols-4"
                  sort={compareWork}
                  columnLimit={COLUMN_LIMIT}
                  moreHref={(status) => `/tickets?assigne=moi&statut=${status}&type=hors_epic`}
                  doneFold={{ open: doneOpen, onToggle: () => setDoneState(doneOpen ? 'replie' : 'ouvert'), days: DONE_VISIBLE_DAYS }}
                />
              ) : (
                <MyWorkList
                  tickets={myTickets}
                  doneOpen={doneOpen}
                  onToggleDone={() => setDoneState(doneOpen ? 'replie' : 'ouvert')}
                  doneDays={DONE_VISIBLE_DAYS}
                  projectName={(t) => projectName.get(t.project_id) ?? null}
                  timeSpent={(t) => (spent.size === 0 ? null : (spent.get(t.id) ?? 0))}
                  action={cardAction}
                  open={openTicket}
                />
              )}
              <p className="mt-2 text-xs text-muted">Les tickets terminés restent affichés {DONE_VISIBLE_DAYS} jours.</p>
            </div>
          )}
        </section>

        <div className="space-y-6">
          <section aria-labelledby="a-traiter">
            <Card>
              <h2 id="a-traiter" className="text-lg">
                À traiter
              </h2>
              <p className="mt-0.5 text-xs text-muted">Demandes du helpdesk que personne n’a encore prises, sur vos projets.</p>
              {toTriage.length === 0 ? (
                <p className="mt-4 rounded-button border border-dashed border-divider px-4 py-6 text-center text-sm text-muted">Aucune demande en attente. Bravo !</p>
              ) : (
                <ul className="mt-3 divide-y divide-line">
                  {toTriage.slice(0, TRIAGE_VISIBLE).map((t) => (
                    <li key={t.id} className="flex flex-col gap-2 py-3 first:pt-0">
                      <div className="min-w-0">
                        <Link to={`/tickets/${t.ticket_number}`} state={openState} className="font-semibold text-navy [overflow-wrap:anywhere] hover:underline">
                          <span className="text-muted">#{t.ticket_number}</span> {t.title}
                        </Link>
                        <p className="mt-0.5 text-xs text-muted [overflow-wrap:anywhere]">
                          {projectName.get(t.project_id)} · {t.requester_name || 'Demandeur inconnu'} · <DateText value={t.created_at} />
                        </p>
                      </div>
                      <Button variant="secondary" size="sm" className="self-start" onClick={() => void assignToMe(t)}>
                        <UserPlus className="h-4 w-4" aria-hidden="true" />
                        M’assigner
                        <span className="sr-only"> le ticket {t.ticket_number}</span>
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {toTriage.length > TRIAGE_VISIBLE && (
                <Link to="/tickets" className="mt-3 inline-block text-sm font-semibold text-periwinkle-pressed hover:underline">
                  Voir les {toTriage.length - TRIAGE_VISIBLE} autres dans Tickets
                </Link>
              )}
            </Card>
          </section>

          <section aria-labelledby="mes-heures">
            <Card>
              <h2 id="mes-heures" className="text-lg">
                Mes heures cette semaine
              </h2>
              <div className="mt-4">
                <WeekHours days={days} today={todayIso} />
              </div>
              {weekendMinutes > 0 && <p className="mt-2 text-xs text-muted">+ {formatHours(weekendMinutes)} h le week-end.</p>}
              <Link to="/feuille-de-temps" className="mt-3 inline-block text-sm font-semibold text-periwinkle-pressed hover:underline">
                Ouvrir ma feuille de temps
              </Link>
            </Card>
          </section>
        </div>
      </div>

      <Modal title="Nouveau ticket" open={choosingProject} onClose={() => setChoosingProject(false)}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            setChoosingProject(false)
            navigate(`/projets/${newTicketProject}?nouveau=1`)
          }}
        >
          <Select label="Dans quel projet ?" value={newTicketProject} onChange={setNewTicketProject} options={projects.map((p) => ({ value: p.id, label: p.name }))} />
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setChoosingProject(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={!newTicketProject}>
              Continuer
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
