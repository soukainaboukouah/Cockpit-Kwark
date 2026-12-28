import { useEffect, useId, useState, type FormEvent } from 'react'
import { ACTIVITY_CONFIG, ASKS_LOCATION, type ActivityType } from '../../lib/activityTypes'
import { rowKey, parseDuration, type GridRow } from '../../lib/timesheet'
import type { TimesheetProject } from '../../types'
import { Alert, Button, Drawer, Input, Select } from '../ui'
import { ActivityTypePicker, BillableField, ClientField, TicketPicker, useClientSuggestions, type FoundTicket, type TicketOption } from './EntryFields'

export type { TicketOption }

type Errors = { ticket?: string; label?: string; hours?: string; line?: string }

/**
 * Panneau « Ajouter une ligne » : type d'activité, puis les champs qui en dépendent.
 *  - Ticket : on cherche le ticket (n° ou titre), le projet en découle.
 *  - Autres types : libellé (obligatoire hors projet), projet et client facultatifs, lieu pour un salon ou un déplacement.
 * Les heures de la semaine (lundi à vendredi) sont facultatives : on peut aussi les saisir dans la grille.
 */
export function AddLineDrawer({
  open,
  subtitle,
  projects,
  weekdays,
  existingKeys,
  onClose,
  onAdd,
}: {
  open: boolean
  subtitle: string
  projects: TimesheetProject[]
  /** Les cinq jours ouvrés affichés (AAAA-MM-JJ), avec leur libellé court. */
  weekdays: { iso: string; label: string }[]
  existingKeys: Set<string>
  onClose: () => void
  onAdd: (row: GridRow, tickets: TicketOption[], hours: Record<string, string>) => void
}) {
  const formId = useId()
  const [type, setType] = useState<ActivityType>('ticket')
  const [ticket, setTicket] = useState<FoundTicket | null>(null)
  const [label, setLabel] = useState('')
  const [projectId, setProjectId] = useState('')
  const [client, setClient] = useState('')
  const [location, setLocation] = useState('')
  const [billable, setBillable] = useState(false)
  const [billableTouched, setBillableTouched] = useState(false)
  const [hours, setHours] = useState<Record<string, string>>({})
  const suggestions = useClientSuggestions(open)
  const [errors, setErrors] = useState<Errors>({})

  // Remise à zéro à chaque ouverture.
  useEffect(() => {
    if (!open) return
    setType('ticket')
    setTicket(null)
    setLabel('')
    setProjectId('')
    setClient('')
    setLocation('')
    setBillable(false)
    setBillableTouched(false)
    setHours({})
    setErrors({})
  }, [open])

  const pickProject = (id: string) => {
    setProjectId(id)
    if (!billableTouched) setBillable(!!id)
    setErrors({})
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const next: Errors = {}
    let row: GridRow | null = null
    const meta = { activity_type: type, client: client.trim() || null, location: ASKS_LOCATION.includes(type) ? location.trim() || null : null, billable }
    if (type === 'ticket') {
      if (!ticket) next.ticket = 'Choisissez un ticket dans la liste (cherchez par numéro ou par titre).'
      else row = { key: rowKey(ticket.project_id, ticket.id, null), project_id: ticket.project_id, ticket_id: ticket.id, label: null, ...meta }
    } else if (projectId) {
      row = { key: rowKey(projectId, null, null), project_id: projectId, ticket_id: null, label: null, ...meta }
    } else {
      const clean = label.trim()
      if (!clean) next.label = 'Indiquez un libellé, par exemple ' + (ACTIVITY_CONFIG[type].placeholder || 'Réunion ou Formation') + '.'
      else row = { key: rowKey(null, null, clean), project_id: null, ticket_id: null, label: clean, ...meta }
    }
    for (const d of weekdays) {
      const parsed = parseDuration(hours[d.iso] ?? '')
      if (parsed.error !== undefined) {
        next.hours = `${d.label} : ${parsed.error}`
        break
      }
    }
    if (row && existingKeys.has(row.key)) next.line = 'Cette ligne existe déjà dans votre feuille.'
    if (Object.keys(next).length > 0 || !row) {
      setErrors(next)
      return
    }
    onAdd(row, ticket ? [ticket] : [], hours)
  }

  const cfg = ACTIVITY_CONFIG[type]
  return (
    <Drawer
      title="Ajouter une ligne"
      subtitle={subtitle}
      open={open}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form={formId}>
            Ajouter la ligne
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="min-w-0 space-y-6">
        <ActivityTypePicker
          value={type}
          onChange={(t) => {
            setType(t)
            setErrors({})
          }}
        />

        {type === 'ticket' ? (
          <TicketPicker
            ticket={ticket}
            onChange={(t) => {
              setTicket(t)
              if (t && !billableTouched) setBillable(true)
            }}
            projects={projects}
            error={errors.ticket}
            onTouch={() => setErrors({})}
          />
        ) : (
          <div className="space-y-4">
            <Input
              label="Libellé"
              value={label}
              onChange={(e) => {
                setLabel(e.target.value)
                setErrors({})
              }}
              maxLength={80}
              placeholder={cfg.placeholder}
              hint="Obligatoire hors projet. Avec un projet, la ligne porte le nom du projet."
              error={errors.label}
            />
            <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2">
              <Select
                label="Projet (facultatif)"
                value={projectId}
                onChange={pickProject}
                options={[{ value: '', label: 'Aucun (hors projet)' }, ...projects.filter((p) => p.status === 'actif').map((p) => ({ value: p.id, label: p.name }))]}
              />
              <ClientField value={client} onChange={setClient} suggestions={suggestions} />
            </div>
            {ASKS_LOCATION.includes(type) && <Input label="Lieu" value={location} onChange={(e) => setLocation(e.target.value)} maxLength={80} placeholder="Paris, Lyon, en ligne…" />}
          </div>
        )}

        {type === 'ticket' && <ClientField value={client} onChange={setClient} suggestions={suggestions} />}

        <BillableField
          value={billable}
          onChange={(v) => {
            setBillable(v)
            setBillableTouched(true)
          }}
        />

        <fieldset className="min-w-0">
          <legend className="text-sm font-semibold text-heading">Heures de la semaine</legend>
          <p className="mb-2 text-xs text-muted">Facultatif : vous pourrez aussi les saisir dans la grille.</p>
          <div className="grid grid-cols-5 gap-2">
            {weekdays.map((d) => (
              <Input
                key={d.iso}
                label={d.label}
                value={hours[d.iso] ?? ''}
                onChange={(e) => {
                  setHours((h) => ({ ...h, [d.iso]: e.target.value }))
                  setErrors({})
                }}
                inputMode="decimal"
                placeholder="–"
                autoComplete="off"
                className="min-w-0"
              />
            ))}
          </div>
          {errors.hours && <p role="alert" className="mt-2 text-sm font-medium text-danger-ink">{errors.hours}</p>}
        </fieldset>

        {errors.line && <Alert tone="error">{errors.line}</Alert>}
      </form>
    </Drawer>
  )
}
