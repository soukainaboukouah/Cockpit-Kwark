import { ArrowLeft, Pencil, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Alert, Avatar, Button, Card, EmptyState, Loader, PriorityBadge, SelectField, StatusBadge, useToast } from '../components/ui'
import { CommentThread } from '../components/tickets/CommentThread'
import { AiBadge } from '../components/tickets/AiBadge'
import { ConfirmByNumberModal } from '../components/tickets/ConfirmByNumberModal'
import { AiSuggestionCard } from '../components/tickets/AiSuggestionCard'
import { SourceBadge } from '../components/tickets/SourceBadge'
import { TicketFormModal } from '../components/tickets/TicketFormModal'
import { useAuth } from '../auth/AuthProvider'
import { categoryLabel } from '../lib/ai'
import { notifyAssignment } from '../lib/email'
import { frenchError } from '../lib/errors'
import { formatDateTime } from '../lib/format'
import { supabase } from '../lib/supabase'
import { restoreTicket, trashTicket } from '../lib/trash'
import { useTicketsRealtime } from '../lib/useTicketsRealtime'
import { PRIORITY_OPTIONS, PROJECT_COLUMNS, STATUS_OPTIONS, TICKET_COLUMNS } from '../lib/tickets'
import type { MemberOption, Project, Ticket, TicketPriority, TicketStatus } from '../types'

/** Fiche d'un ticket. Les règles d'accès de la base décident qui la voit et qui peut la modifier. */
export function TicketPage() {
  const { ticketNumber } = useParams()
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
  // Brouillon de réponse de l'IA (proposé, validé ou modifié) : pré-remplit la réponse au demandeur.
  const [aiDraft, setAiDraft] = useState<string | null>(null)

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

  // Temps réel : la fiche suit les changements du ticket (ex. l'analyse IA qui se termine).
  useTicketsRealtime(
    `fiche-${ticketNumber}`,
    ticket ? `id=eq.${ticket.id}` : undefined,
    (t) => setTicket(t),
    () => undefined,
    () => void load(),
  )

  const names = useMemo(() => new Map(members.map((m) => [m.id, m.full_name || m.email])), [members])
  const assigneeName = ticket?.assignee_id ? (names.get(ticket.assignee_id) ?? 'Membre du projet') : null

  const canEdit = !!project && profile?.role !== 'collaborateur' && project.status === 'actif'
  const backTo = profile?.role === 'collaborateur' ? '/mes-demandes' : project ? `/projets/${project.id}` : '/projets'
  const backLabel = profile?.role === 'collaborateur' ? 'Mes demandes' : (project?.name ?? 'Projets')

  // Réponse au demandeur par e-mail : ticket helpdesk avec adresse, personne de l'équipe, projet actif.
  const canEmailRequester = canEdit && ticket?.source === 'helpdesk' && !!ticket.requester_email

  const update = async (values: { status?: TicketStatus; priority?: TicketPriority; assignee_id?: string | null }) => {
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

  const remove = async () => {
    if (!ticket) return
    await trashTicket(ticket.id)
    navigate(backTo, { replace: true })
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
      <Link to={backTo} className="inline-flex items-center gap-1.5 text-sm font-semibold text-periwinkle-pressed hover:underline">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {backLabel}
      </Link>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-muted">#{ticket.ticket_number}</span>
            <SourceBadge source={ticket.source} />
            <StatusBadge status={ticket.status} />
            <PriorityBadge priority={ticket.priority} />
            <AiBadge status={ticket.ai_status} />
          </div>
          <h1 className="mt-2 text-3xl [overflow-wrap:anywhere]">{ticket.title}</h1>
        </div>
        {(canEdit || isAdmin) && (
          <div className="flex shrink-0 flex-wrap gap-2">
            {canEdit && (
              <Button variant="secondary" onClick={() => setEditing(true)}>
                <Pencil className="h-4 w-4" aria-hidden="true" />
                Modifier
              </Button>
            )}
            {(canEdit || isAdmin) && (
              <Button variant="danger" onClick={() => setDeleting(true)}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Supprimer
              </Button>
            )}
          </div>
        )}
      </div>

      {actionError && <Alert tone="error">{actionError}</Alert>}
      {project?.status === 'archive' && <Alert tone="warning">Ce projet est archivé : le ticket est en lecture seule.</Alert>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-6">
          <Card>
            <h2 className="text-lg">Description</h2>
            {ticket.description ? (
              <p className="mt-2 whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{ticket.description}</p>
            ) : (
              <p className="mt-2 text-sm text-muted">Aucune description.</p>
            )}
          </Card>
          {profile?.role !== 'collaborateur' && ticket.source === 'helpdesk' && (
            <AiSuggestionCard ticket={ticket} canAct={canEdit} onChanged={() => void load()} onDraft={setAiDraft} />
          )}
          <CommentThread
            ticketId={ticket.id}
            ticketNumber={ticket.ticket_number}
            canEmailRequester={canEmailRequester}
            requesterEmail={ticket.requester_email}
            requesterName={ticket.requester_name}
            aiDraft={aiDraft}
          />
        </div>

        <aside aria-label="Informations du ticket" className="space-y-4">
          <Card>
            <div className="space-y-4">
              <SelectField label="Statut" value={ticket.status} disabled={!canEdit || saving} onChange={(e) => void update({ status: e.target.value as TicketStatus })}>
                {STATUS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </SelectField>
              <SelectField label="Priorité" value={ticket.priority} disabled={!canEdit || saving} onChange={(e) => void update({ priority: e.target.value as TicketPriority })}>
                {PRIORITY_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </SelectField>
              {canEdit ? (
                <SelectField label="Assigné à" value={ticket.assignee_id ?? ''} disabled={saving} onChange={(e) => void update({ assignee_id: e.target.value || null })}>
                  <option value="">Non assigné</option>
                  {ticket.assignee_id && !names.has(ticket.assignee_id) && <option value={ticket.assignee_id}>Membre du projet</option>}
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name || m.email}
                    </option>
                  ))}
                </SelectField>
              ) : (
                <div>
                  <p className="text-sm font-semibold text-navy">Assigné à</p>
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
            </div>
          </Card>

          <Card>
            <dl className="space-y-3 text-sm">
              {ticket.source === 'helpdesk' && (ticket.requester_name || ticket.requester_email) && (
                <div>
                  <dt className="font-semibold text-navy">Demandeur</dt>
                  <dd className="mt-0.5 [overflow-wrap:anywhere]">
                    {ticket.requester_name}
                    {ticket.requester_email && <span className="block text-muted">{ticket.requester_email}</span>}
                  </dd>
                </div>
              )}
              {ticket.category && (
                <div>
                  <dt className="font-semibold text-navy">Catégorie</dt>
                  <dd className="mt-0.5">{categoryLabel(ticket.category)}</dd>
                </div>
              )}
              <div>
                <dt className="font-semibold text-navy">Créé le</dt>
                <dd className="mt-0.5">{formatDateTime(ticket.created_at)}</dd>
              </div>
              <div>
                <dt className="font-semibold text-navy">Dernière modification</dt>
                <dd className="mt-0.5">{formatDateTime(ticket.updated_at)}</dd>
              </div>
              {ticket.resolved_at && (
                <div>
                  <dt className="font-semibold text-navy">Résolu le</dt>
                  <dd className="mt-0.5">{formatDateTime(ticket.resolved_at)}</dd>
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
      <ConfirmByNumberModal open={deleting} ticketNumber={ticket.ticket_number} title={`Supprimer le ticket n° ${ticket.ticket_number} ?`} confirmLabel="Supprimer" onConfirm={remove} onClose={() => setDeleting(false)}>
        <p className="[overflow-wrap:anywhere]"><strong>{ticket.title}</strong></p>
        <p className="mt-2">Le ticket ira dans la corbeille : vous pourrez le restaurer pendant 30 jours.</p>
      </ConfirmByNumberModal>
    </div>
  )
}
