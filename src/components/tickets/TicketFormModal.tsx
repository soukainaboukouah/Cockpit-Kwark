import { useState, type FormEvent } from 'react'
import { Alert, Button, Input, Modal, SelectField, Textarea } from '../ui'
import { notifyAssignment } from '../../lib/email'
import { frenchError } from '../../lib/errors'
import { supabase } from '../../lib/supabase'
import { PRIORITY_OPTIONS, TICKET_COLUMNS } from '../../lib/tickets'
import type { MemberOption, Ticket, TicketPriority } from '../../types'

/** Création (sans `ticket`) ou modification d'un ticket : titre, description, priorité, assigné. */
export function TicketFormModal({
  projectId,
  ticket,
  members,
  onClose,
  onSaved,
}: {
  projectId: string
  ticket?: Ticket
  members: MemberOption[]
  onClose: () => void
  onSaved: (ticket: Ticket) => void
}) {
  const [title, setTitle] = useState(ticket?.title ?? '')
  const [description, setDescription] = useState(ticket?.description ?? '')
  const [priority, setPriority] = useState<TicketPriority>(ticket?.priority ?? 'normale')
  const [assigneeId, setAssigneeId] = useState(ticket?.assignee_id ?? '')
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
      : supabase.from('tickets').insert({ ...values, project_id: projectId })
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
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Priorité" value={priority} onChange={(e) => setPriority(e.target.value as TicketPriority)}>
            {PRIORITY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Assigné à"
            value={assigneeId}
            onChange={(e) => setAssigneeId(e.target.value)}
            hint={members.length === 0 ? 'Aucun membre dans ce projet pour l’instant.' : undefined}
          >
            <option value="">Non assigné</option>
            {orphanAssignee && <option value={ticket!.assignee_id!}>Personne retirée du projet</option>}
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.full_name || m.email}
              </option>
            ))}
          </SelectField>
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
