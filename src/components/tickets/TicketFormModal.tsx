import { useState, type FormEvent } from 'react'
import { Alert, Button, Input, Modal, Select, Textarea } from '../ui'
import { notifyAssignment } from '../../lib/email'
import { frenchError } from '../../lib/errors'
import { ISSUE_TYPE_OPTIONS, POINTS_CHIPS, pointsFromValue } from '../../lib/issueTypes'
import { supabase } from '../../lib/supabase'
import { PRIORITY_SELECT, TICKET_COLUMNS } from '../../lib/tickets'
import type { IssueType, MemberOption, Sprint, Ticket, TicketPriority } from '../../types'

/**
 * Création (sans `ticket`) ou modification d'un ticket : titre, description, priorité, assigné.
 * À la création seulement : type, story points, Epic et sprint (ensuite, ils se modifient sur place dans la fiche).
 */
export function TicketFormModal({
  projectId,
  ticket,
  members,
  epics = [],
  sprints = [],
  defaultSprintId = '',
  onClose,
  onSaved,
}: {
  projectId: string
  ticket?: Ticket
  members: MemberOption[]
  epics?: Ticket[]
  /** Sprints ouverts du projet (à la création). */
  sprints?: Sprint[]
  defaultSprintId?: string
  onClose: () => void
  onSaved: (ticket: Ticket) => void
}) {
  const [title, setTitle] = useState(ticket?.title ?? '')
  const [description, setDescription] = useState(ticket?.description ?? '')
  const [priority, setPriority] = useState<TicketPriority>(ticket?.priority ?? 'normale')
  const [assigneeId, setAssigneeId] = useState(ticket?.assignee_id ?? '')
  const [issueType, setIssueType] = useState<IssueType>('tache')
  const [points, setPoints] = useState('?')
  const [epicId, setEpicId] = useState('')
  const [sprintId, setSprintId] = useState(defaultSprintId)
  const [titleError, setTitleError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // Personne assignée qui ne fait plus partie du projet : on la garde visible pour ne rien perdre en silence.
  const orphanAssignee = ticket?.assignee_id && !members.some((m) => m.id === ticket.assignee_id)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!title.trim()) return setTitleError('Le titre est obligatoire.')
    setTitleError(null)

    setSaving(true)
    const values = {
      title: title.trim(),
      description: description.trim(),
      priority,
      assignee_id: assigneeId || null,
    }
    const query = ticket
      ? supabase.from('tickets').update(values).eq('id', ticket.id)
      : supabase.from('tickets').insert({
          ...values,
          project_id: projectId,
          issue_type: issueType,
          parent_id: issueType === 'epic' ? null : epicId || null,
          story_points: issueType === 'epic' ? null : pointsFromValue(points),
          sprint_id: issueType === 'epic' ? null : sprintId || null,
        })
    const { data, error: saveError } = await query.select(TICKET_COLUMNS).single()
    if (saveError) {
      setError(frenchError(saveError, 'Le ticket n’a pas pu être enregistré. Réessayez.'))
      setSaving(false)
      return
    }
    const saved = data as unknown as Ticket
    // Nouvelle personne assignée : e-mail en arrière-plan (jamais bloquant).
    if (saved.assignee_id && saved.assignee_id !== ticket?.assignee_id) void notifyAssignment(saved.id)
    onSaved(saved)
  }

  return (
    <Modal title={ticket ? `Modifier le ticket #${ticket.ticket_number}` : 'Nouveau ticket'} open onClose={() => !saving && onClose()}>
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input
          label="Titre"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value)
            if (titleError) setTitleError(null)
          }}
          error={titleError}
          maxLength={200}
          autoFocus
          required
        />
        <Textarea
          label="Description"
          hint="Contexte, étapes pour reproduire, résultat attendu…"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={5}
          maxLength={10000}
        />
        {!ticket && (
          <div className="grid gap-4 sm:grid-cols-2">
            {/* Une sous-tâche se crée depuis la fiche de son ticket parent. */}
            <Select label="Type" value={issueType} options={ISSUE_TYPE_OPTIONS.filter((o) => o.value !== 'sous_tache')} onChange={(v) => setIssueType(v as IssueType)} />
            {issueType !== 'epic' && (
              <Select label="Story points" value={points} options={POINTS_CHIPS.map((o) => ({ value: o.value, label: o.value === '?' ? '? (à estimer)' : o.label }))} onChange={setPoints} />
            )}
            {issueType !== 'epic' && epics.length > 0 && (
              <Select label="Epic" className="sm:col-span-2" value={epicId} options={[{ value: '', label: 'Aucune' }, ...epics.map((e) => ({ value: e.id, label: e.title }))]} onChange={setEpicId} />
            )}
            {issueType !== 'epic' && sprints.length > 0 && (
              <Select label="Sprint" className="sm:col-span-2" value={sprintId} options={[{ value: '', label: 'Backlog' }, ...sprints.map((s) => ({ value: s.id, label: s.name }))]} onChange={setSprintId} />
            )}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Priorité" value={priority} options={PRIORITY_SELECT} onChange={(v) => setPriority(v as TicketPriority)} />
          <Select
            label="Assigné à"
            value={assigneeId}
            onChange={setAssigneeId}
            hint={members.length === 0 ? 'Aucun membre dans ce projet pour l’instant.' : undefined}
            options={[
              { value: '', label: 'Non assigné' },
              ...(orphanAssignee ? [{ value: ticket!.assignee_id!, label: 'Personne retirée du projet' }] : []),
              ...members.map((m) => ({ value: m.id, label: m.full_name || m.email })),
            ]}
          />
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-3 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Annuler
          </Button>
          <Button type="submit" loading={saving}>
            {saving ? 'Enregistrement…' : ticket ? 'Enregistrer' : 'Créer le ticket'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
