import { Search } from 'lucide-react'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { ACTIVITY_CONFIG, ACTIVITY_TYPES, ASKS_LOCATION, type ActivityType } from '../../lib/activityTypes'
import { supabase } from '../../lib/supabase'
import { rowKey, parseDuration, type GridRow } from '../../lib/timesheet'
import type { TimesheetProject } from '../../types'
import { Alert, Button, cx, Drawer, Input, SelectField } from '../ui'

export interface TicketOption {
  id: string
  ticket_number: number
  title: string
}
interface FoundTicket extends TicketOption {
  project_id: string
}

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
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<FoundTicket[]>([])
  const [searching, setSearching] = useState(false)
  const [ticket, setTicket] = useState<FoundTicket | null>(null)
  const [label, setLabel] = useState('')
  const [projectId, setProjectId] = useState('')
  const [client, setClient] = useState('')
  const [location, setLocation] = useState('')
  const [billable, setBillable] = useState(false)
  const [billableTouched, setBillableTouched] = useState(false)
  const [hours, setHours] = useState<Record<string, string>>({})
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [errors, setErrors] = useState<Errors>({})

  // Remise à zéro à chaque ouverture, et clients déjà saisis (suggestions).
  useEffect(() => {
    if (!open) return
    setType('ticket')
    setQuery('')
    setFound([])
    setTicket(null)
    setLabel('')
    setProjectId('')
    setClient('')
    setLocation('')
    setBillable(false)
    setBillableTouched(false)
    setHours({})
    setErrors({})
    let cancelled = false
    void supabase
      .from('time_entries')
      .select('client')
      .not('client', 'is', null)
      .limit(300)
      .then(({ data }) => {
        if (cancelled) return
        setSuggestions([...new Set(((data ?? []) as { client: string }[]).map((r) => r.client.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr')))
      })
    return () => {
      cancelled = true
    }
  }, [open])

  // Recherche de ticket par numéro ou par titre (la base ne renvoie que ceux que la personne a le droit de lire).
  useEffect(() => {
    if (type !== 'ticket' || ticket) return
    const q = query.trim()
    if (q.length < 2 && !/^\d+$/.test(q)) {
      setFound([])
      return
    }
    let cancelled = false
    setSearching(true)
    const timer = window.setTimeout(() => {
      const base = supabase.from('tickets').select('id, ticket_number, title, project_id').order('ticket_number', { ascending: false }).limit(8)
      const request = /^\d+$/.test(q) ? base.eq('ticket_number', Number(q)) : base.ilike('title', `%${q.replace(/[%_,]/g, ' ')}%`)
      void request.then(({ data }) => {
        if (cancelled) return
        setFound((data ?? []) as FoundTicket[])
        setSearching(false)
      })
    }, 250)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [query, type, ticket])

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
        <fieldset className="min-w-0">
          <legend className="mb-2 text-sm font-semibold text-navy">Type d’activité</legend>
          <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
            {ACTIVITY_TYPES.map((t) => {
              const c = ACTIVITY_CONFIG[t]
              return (
                <label
                  key={t}
                  className={cx(
                    'flex min-h-12 cursor-pointer items-center gap-3 rounded-button border-2 px-3 py-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-periwinkle-pressed',
                    type === t ? 'border-action bg-act-ticket-soft/40' : 'border-line bg-white hover:border-field',
                  )}
                >
                  <input
                    type="radio"
                    name="activity-type"
                    value={t}
                    checked={type === t}
                    onChange={() => {
                      setType(t)
                      setErrors({})
                    }}
                    className="sr-only"
                  />
                  <span aria-hidden="true" className={cx('size-2.5 shrink-0 rounded-sm', c.dot)} />
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-navy">{c.label}</span>
                    <span className="block text-[11px] leading-tight text-muted">{c.help}</span>
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>

        {type === 'ticket' ? (
          <div className="space-y-2">
            {ticket ? (
              <div>
                <p className="text-sm font-semibold text-navy">Ticket</p>
                <div className="mt-1.5 flex items-start justify-between gap-3 rounded-field border border-field bg-page px-3 py-2">
                  <p className="min-w-0 text-sm [overflow-wrap:anywhere]">
                    <strong>#{ticket.ticket_number}</strong> · {ticket.title}
                    <span className="block text-xs text-muted">{projects.find((p) => p.id === ticket.project_id)?.name ?? 'Projet'}</span>
                  </p>
                  <Button type="button" variant="ghost" size="sm" onClick={() => { setTicket(null); setQuery('') }}>
                    Changer
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <Input
                  label="Ticket"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value)
                    setErrors({})
                  }}
                  placeholder="Rechercher par n° ou titre (ex. 1628)"
                  autoComplete="off"
                  error={errors.ticket}
                />
                {searching && <p className="text-xs text-muted">Recherche…</p>}
                {!searching && query.trim().length >= 2 && found.length === 0 && <p className="text-xs text-muted">Aucun ticket trouvé.</p>}
                {found.length > 0 && (
                  <ul aria-label="Tickets trouvés" className="divide-y divide-line overflow-hidden rounded-field border border-line">
                    {found.map((t) => (
                      <li key={t.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setTicket(t)
                            if (!billableTouched) setBillable(true)
                            setErrors({})
                          }}
                          className="flex w-full items-start gap-2 px-3 py-2 text-left text-sm hover:bg-page focus-visible:bg-page"
                        >
                          <Search className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
                          <span className="min-w-0 [overflow-wrap:anywhere]">
                            <strong>#{t.ticket_number}</strong> · {t.title}
                            <span className="block text-xs text-muted">{projects.find((p) => p.id === t.project_id)?.name ?? 'Projet'}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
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
              <SelectField label="Projet (facultatif)" value={projectId} onChange={(e) => pickProject(e.target.value)}>
                <option value="">Aucun (hors projet)</option>
                {projects
                  .filter((p) => p.status === 'actif')
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </SelectField>
              <ClientField value={client} onChange={setClient} suggestions={suggestions} />
            </div>
            {ASKS_LOCATION.includes(type) && <Input label="Lieu" value={location} onChange={(e) => setLocation(e.target.value)} maxLength={80} placeholder="Paris, Lyon, en ligne…" />}
          </div>
        )}

        {type === 'ticket' && <ClientField value={client} onChange={setClient} suggestions={suggestions} />}

        <fieldset className="min-w-0 rounded-card bg-page p-4">
          <legend className="sr-only">Facturable au client</legend>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-navy">Facturable au client</p>
              <p className="text-xs text-muted">Sert aux exports et à la répartition.</p>
            </div>
            <div className="inline-flex rounded-button bg-neutral-soft p-1" role="radiogroup" aria-label="Facturable au client">
              {([true, false] as const).map((v) => (
                <label key={String(v)} className={cx('cursor-pointer rounded-field px-4 py-1.5 text-sm font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-periwinkle-pressed', billable === v ? 'bg-white text-navy shadow-card' : 'text-muted')}>
                  <input
                    type="radio"
                    name="billable"
                    checked={billable === v}
                    onChange={() => {
                      setBillable(v)
                      setBillableTouched(true)
                    }}
                    className="sr-only"
                  />
                  {v ? 'Oui' : 'Non'}
                </label>
              ))}
            </div>
          </div>
        </fieldset>

        <fieldset className="min-w-0">
          <legend className="text-sm font-semibold text-navy">Heures de la semaine</legend>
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

function ClientField({ value, onChange, suggestions }: { value: string; onChange: (v: string) => void; suggestions: string[] }) {
  const listId = useId()
  return (
    <div className="min-w-0">
      <Input label="Client / partenaire (facultatif)" value={value} onChange={(e) => onChange(e.target.value)} maxLength={80} list={listId} autoComplete="off" />
      <datalist id={listId}>
        {suggestions.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </div>
  )
}
