import { useEffect, useState, type FormEvent } from 'react'
import { Button, Input, Modal, SelectField } from '../ui'
import { supabase } from '../../lib/supabase'
import { rowKey, type GridRow } from '../../lib/timesheet'
import type { TimesheetProject } from '../../types'

export interface TicketOption {
  id: string
  ticket_number: number
  title: string
}

const NONE = '__none__'

/** Fenêtre « Ajouter une ligne » : un projet, un ticket d'un projet, ou « Hors projet » avec un libellé libre. */
export function AddTimeRowModal({
  open,
  projects,
  existingKeys,
  onClose,
  onAdd,
}: {
  open: boolean
  projects: TimesheetProject[]
  existingKeys: Set<string>
  onClose: () => void
  onAdd: (row: GridRow, tickets: TicketOption[]) => void
}) {
  const [projectId, setProjectId] = useState('')
  const [ticketId, setTicketId] = useState('')
  const [label, setLabel] = useState('')
  const [tickets, setTickets] = useState<TicketOption[]>([])
  const [loadingTickets, setLoadingTickets] = useState(false)
  const [errors, setErrors] = useState<{ project?: string; label?: string }>({})

  // Remise à zéro à chaque ouverture.
  useEffect(() => {
    if (open) {
      setProjectId('')
      setTicketId('')
      setLabel('')
      setTickets([])
      setErrors({})
    }
  }, [open])

  // Tickets du projet choisi (la base ne renvoie que ceux que la personne a le droit de lire).
  useEffect(() => {
    setTicketId('')
    setTickets([])
    if (!projectId || projectId === NONE) return
    let cancelled = false
    setLoadingTickets(true)
    void supabase
      .from('tickets')
      .select('id, ticket_number, title')
      .eq('project_id', projectId)
      .order('ticket_number', { ascending: false })
      .limit(200)
      .then(({ data }) => {
        if (cancelled) return
        setTickets((data ?? []) as TicketOption[])
        setLoadingTickets(false)
      })
    return () => {
      cancelled = true
    }
  }, [projectId])

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    const next: { project?: string; label?: string } = {}
    if (!projectId) next.project = 'Choisissez un projet, ou « Hors projet ».'
    const isFree = projectId === NONE
    const cleanLabel = label.trim()
    if (isFree && cleanLabel === '') next.label = 'Indiquez un libellé, par exemple Réunion ou Formation.'
    if (Object.keys(next).length > 0) {
      setErrors(next)
      return
    }
    const row: GridRow = isFree
      ? { key: rowKey(null, null, cleanLabel), project_id: null, ticket_id: null, label: cleanLabel }
      : { key: rowKey(projectId, ticketId || null, null), project_id: projectId, ticket_id: ticketId || null, label: null }
    if (existingKeys.has(row.key)) {
      setErrors(isFree ? { label: 'Cette ligne existe déjà dans votre feuille.' } : { project: 'Cette ligne existe déjà dans votre feuille.' })
      return
    }
    onAdd(row, tickets)
  }

  return (
    <Modal title="Ajouter une ligne" open={open} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <SelectField
          label="Projet"
          value={projectId}
          onChange={(e) => {
            setProjectId(e.target.value)
            setErrors({})
          }}
          error={errors.project}
          autoFocus
        >
          <option value="">Choisir…</option>
          {projects
            .filter((p) => p.status === 'actif')
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          <option value={NONE}>Hors projet (réunion, formation…)</option>
        </SelectField>

        {projectId === NONE && (
          <Input
            label="Libellé de l’activité"
            value={label}
            onChange={(e) => {
              setLabel(e.target.value)
              setErrors({})
            }}
            maxLength={80}
            placeholder="Réunion, Formation…"
            error={errors.label}
          />
        )}

        {projectId && projectId !== NONE && (
          <SelectField
            label="Ticket (facultatif)"
            value={ticketId}
            onChange={(e) => setTicketId(e.target.value)}
            disabled={loadingTickets}
            hint={loadingTickets ? 'Chargement des tickets…' : tickets.length === 0 ? 'Aucun ticket à afficher pour ce projet.' : undefined}
          >
            <option value="">Aucun : le projet en général</option>
            {tickets.map((t) => (
              <option key={t.id} value={t.id}>
                #{t.ticket_number} · {t.title.length > 60 ? `${t.title.slice(0, 60)}…` : t.title}
              </option>
            ))}
          </SelectField>
        )}

        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit">Ajouter</Button>
        </div>
      </form>
    </Modal>
  )
}
