import { useEffect, useId, useState, type FormEvent } from 'react'
import { ACTIVITY_CONFIG, ASKS_LOCATION, isActivityType, type ActivityType } from '../../lib/activityTypes'
import { createEntry, updateEntry, type EntryInput } from '../../lib/timeEntries'
import { dayFullLabel, formatHours, formatTimeOfDay, parseDuration, parseISODate, parseTimeOfDay } from '../../lib/timesheet'
import type { TimeEntry, TimesheetProject } from '../../types'
import { Alert, Button, Drawer, Input, Select, Textarea } from '../ui'
import { ActivityTypePicker, BillableField, ClientField, TicketPicker, useClientSuggestions, type FoundTicket, type TicketOption } from './EntryFields'

/** Valeurs de départ d'une nouvelle saisie (par exemple celles de la ligne d'une case de la grille). */
export interface EntryPrefill {
  type?: ActivityType
  ticket?: FoundTicket | null
  projectId?: string
  label?: string
  client?: string
  location?: string
  billable?: boolean
}

type Errors = { ticket?: string; label?: string; duration?: string; start?: string; form?: string }

const defaultType = (e: TimeEntry): ActivityType => (isActivityType(e.activity_type) ? e.activity_type : e.ticket_id ? 'ticket' : e.project_id ? 'projet' : 'tache')

/**
 * Panneau « Ajouter une activité » / « Modifier la saisie » d'une journée : une seule saisie
 * (type, ticket ou projet ou libellé, heure de début facultative, durée, commentaire).
 * Il enregistre lui-même puis prévient la page avec la saisie renvoyée par la base.
 */
export function EntryDrawer({
  open,
  date,
  entry,
  prefill,
  projects,
  ticketLabels,
  onClose,
  onSaved,
}: {
  open: boolean
  /** Jour de la saisie (AAAA-MM-JJ). */
  date: string
  /** Saisie à modifier ; sans elle, on crée une saisie. */
  entry?: TimeEntry | null
  prefill?: EntryPrefill
  projects: TimesheetProject[]
  ticketLabels: Record<string, TicketOption>
  onClose: () => void
  onSaved: (entry: TimeEntry, mode: 'create' | 'edit') => void
}) {
  const formId = useId()
  const editing = !!entry
  const [type, setType] = useState<ActivityType>('ticket')
  const [ticket, setTicket] = useState<FoundTicket | null>(null)
  const [label, setLabel] = useState('')
  const [projectId, setProjectId] = useState('')
  const [client, setClient] = useState('')
  const [location, setLocation] = useState('')
  const [billable, setBillable] = useState(false)
  const [billableTouched, setBillableTouched] = useState(false)
  const [startTime, setStartTime] = useState('')
  const [duration, setDuration] = useState('')
  const [comment, setComment] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [saving, setSaving] = useState(false)
  const suggestions = useClientSuggestions(open)

  // Remplissage à chaque ouverture : la saisie à modifier, sinon les valeurs proposées, sinon un formulaire vide.
  useEffect(() => {
    if (!open) return
    setErrors({})
    setSaving(false)
    setBillableTouched(!!entry)
    if (entry) {
      const t = entry.ticket_id ? ticketLabels[entry.ticket_id] : null
      setType(defaultType(entry))
      setTicket(entry.ticket_id && entry.project_id ? { id: entry.ticket_id, ticket_number: t?.ticket_number ?? 0, title: t?.title ?? 'Ticket', project_id: entry.project_id } : null)
      setLabel(entry.activity_label ?? '')
      setProjectId(entry.ticket_id ? '' : (entry.project_id ?? ''))
      setClient(entry.client ?? '')
      setLocation(entry.location ?? '')
      setBillable(entry.billable)
      setStartTime(formatTimeOfDay(entry.start_time))
      setDuration(formatHours(entry.duration_minutes))
      setComment(entry.comment)
      return
    }
    setType(prefill?.type ?? 'ticket')
    setTicket(prefill?.ticket ?? null)
    setLabel(prefill?.label ?? '')
    setProjectId(prefill?.projectId ?? '')
    setClient(prefill?.client ?? '')
    setLocation(prefill?.location ?? '')
    setBillable(prefill?.billable ?? false)
    setStartTime('')
    setDuration('')
    setComment('')
    // Les valeurs de départ sont lues une seule fois, à l'ouverture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const submit = async (ev: FormEvent) => {
    ev.preventDefault()
    if (saving) return
    const next: Errors = {}
    let target: Pick<EntryInput, 'project_id' | 'ticket_id' | 'activity_label'> | null = null
    if (type === 'ticket') {
      if (!ticket) next.ticket = 'Choisissez un ticket dans la liste (cherchez par numéro ou par titre).'
      else target = { project_id: ticket.project_id, ticket_id: ticket.id, activity_label: null }
    } else if (projectId) {
      target = { project_id: projectId, ticket_id: null, activity_label: null }
    } else {
      const clean = label.trim()
      if (!clean) next.label = 'Indiquez un libellé, par exemple ' + (ACTIVITY_CONFIG[type].placeholder || 'Réunion ou Formation') + '.'
      else target = { project_id: null, ticket_id: null, activity_label: clean }
    }
    const parsed = parseDuration(duration)
    if (parsed.error !== undefined) next.duration = parsed.error
    else if (parsed.minutes === 0) next.duration = 'Indiquez une durée, par exemple 1,5 ou 1h30.'
    const time = parseTimeOfDay(startTime)
    if (time.error !== undefined) next.start = time.error
    if (Object.keys(next).length > 0 || !target || parsed.minutes === undefined || time.time === undefined) {
      setErrors(next)
      return
    }
    const input: Omit<EntryInput, 'work_date'> = {
      ...target,
      duration_minutes: parsed.minutes,
      comment: comment.trim(),
      activity_type: type,
      client: client.trim() || null,
      location: ASKS_LOCATION.includes(type) ? location.trim() || null : null,
      billable,
      start_time: time.time,
    }
    setSaving(true)
    setErrors({})
    const result = editing ? await updateEntry(entry.id, input) : await createEntry({ ...input, work_date: date })
    setSaving(false)
    if (result.error !== undefined) {
      setErrors({ form: result.error })
      return
    }
    onSaved(result.entry, editing ? 'edit' : 'create')
  }

  const cfg = ACTIVITY_CONFIG[type]
  const projectOptions = [
    { value: '', label: 'Aucun (hors projet)' },
    ...projects.filter((p) => p.status === 'actif' || p.id === projectId).map((p) => ({ value: p.id, label: p.name })),
  ]
  return (
    <Drawer
      title={editing ? 'Modifier la saisie' : 'Ajouter une activité'}
      subtitle={dayFullLabel(parseISODate(date))}
      open={open}
      onClose={() => {
        if (!saving) onClose()
      }}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Annuler
          </Button>
          <Button type="submit" form={formId} loading={saving}>
            {editing ? 'Enregistrer' : 'Ajouter'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={(e) => void submit(e)} noValidate className="min-w-0 space-y-6">
        <ActivityTypePicker
          value={type}
          onChange={(t) => {
            setType(t)
            setErrors({})
          }}
          name="entry-activity-type"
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
              hint="Obligatoire hors projet. Avec un projet, la saisie porte le nom du projet."
              error={errors.label}
            />
            <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2">
              <Select
                label="Projet (facultatif)"
                value={projectId}
                onChange={(id) => {
                  setProjectId(id)
                  if (!billableTouched) setBillable(!!id)
                  setErrors({})
                }}
                options={projectOptions}
              />
              <ClientField value={client} onChange={setClient} suggestions={suggestions} />
            </div>
            {ASKS_LOCATION.includes(type) && <Input label="Lieu" value={location} onChange={(e) => setLocation(e.target.value)} maxLength={80} placeholder="Paris, Lyon, en ligne…" />}
          </div>
        )}

        {type === 'ticket' && <ClientField value={client} onChange={setClient} suggestions={suggestions} />}

        <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2">
          <Input
            label="Heure de début (facultatif)"
            value={startTime}
            onChange={(e) => {
              setStartTime(e.target.value)
              setErrors((prev) => ({ ...prev, start: undefined, form: undefined }))
            }}
            inputMode="numeric"
            autoComplete="off"
            placeholder="09:30"
            maxLength={6}
            hint="Sert à ordonner la journée."
            error={errors.start}
          />
          <Input
            label="Durée"
            value={duration}
            onChange={(e) => {
              setDuration(e.target.value)
              setErrors((prev) => ({ ...prev, duration: undefined, form: undefined }))
            }}
            inputMode="decimal"
            autoComplete="off"
            placeholder="1,5 ou 1h30"
            maxLength={8}
            hint="Par pas de 15 minutes."
            error={errors.duration}
          />
        </div>

        <Textarea label="Commentaire (facultatif)" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} rows={3} />

        <BillableField
          value={billable}
          onChange={(v) => {
            setBillable(v)
            setBillableTouched(true)
          }}
        />

        {errors.form && <Alert tone="error">{errors.form}</Alert>}
      </form>
    </Drawer>
  )
}
