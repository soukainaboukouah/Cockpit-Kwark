import { Search } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { ACTIVITY_CONFIG, ACTIVITY_TYPES, type ActivityType } from '../../lib/activityTypes'
import { supabase } from '../../lib/supabase'
import type { TimesheetProject } from '../../types'
import { Button, cx, Input } from '../ui'

/*
 * Champs communs aux deux panneaux de saisie : « Ajouter une ligne » (semaine) et « Ajouter une activité » (jour).
 * Les extraire évite d'écrire deux fois la même recherche de ticket, les mêmes types d'activité, etc.
 */

export interface TicketOption {
  id: string
  ticket_number: number
  title: string
  /** Sprint du ticket (jamais lu par un collaborateur). */
  sprint?: { name: string } | null
}
export interface FoundTicket extends TicketOption {
  project_id: string
}

/** Les 11 types d'activité, en grille de choix (boutons radio). */
export function ActivityTypePicker({ value, onChange, name = 'activity-type' }: { value: ActivityType; onChange: (t: ActivityType) => void; name?: string }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-semibold text-heading">Type d’activité</legend>
      <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
        {ACTIVITY_TYPES.map((t) => {
          const c = ACTIVITY_CONFIG[t]
          return (
            <label
              key={t}
              className={cx(
                'flex min-h-12 cursor-pointer items-center gap-3 rounded-button border-2 px-3 py-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-periwinkle-pressed',
                value === t ? 'border-action bg-act-ticket-soft/40' : 'border-line bg-surface hover:border-field',
              )}
            >
              <input type="radio" name={name} value={t} checked={value === t} onChange={() => onChange(t)} className="sr-only" />
              <span aria-hidden="true" className={cx('size-2.5 shrink-0 rounded-sm', c.dot)} />
              <span className="min-w-0">
                <span className="block text-sm font-bold text-heading">{c.label}</span>
                <span className="block text-[11px] leading-tight text-muted">{c.help}</span>
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

/**
 * Choix d'un ticket : recherche par numéro ou par titre (la base ne renvoie que les tickets que la personne a le droit de lire).
 * Une fois choisi, le ticket s'affiche avec un bouton « Changer ».
 */
export function TicketPicker({
  ticket,
  onChange,
  projects,
  error,
  onTouch,
}: {
  ticket: FoundTicket | null
  onChange: (t: FoundTicket | null) => void
  projects: TimesheetProject[]
  error?: string
  /** Appelé dès que la personne tape ou choisit (pour effacer une erreur affichée plus haut). */
  onTouch?: () => void
}) {
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<FoundTicket[]>([])
  const [searching, setSearching] = useState(false)

  useEffect(() => {
    if (ticket) return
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
  }, [query, ticket])

  const projectName = (id: string) => projects.find((p) => p.id === id)?.name ?? 'Projet'

  if (ticket) {
    return (
      <div>
        <p className="text-sm font-semibold text-heading">Ticket</p>
        <div className="mt-1.5 flex items-start justify-between gap-3 rounded-field border border-field bg-page px-3 py-2">
          <p className="min-w-0 text-sm [overflow-wrap:anywhere]">
            <strong>#{ticket.ticket_number}</strong> · {ticket.title}
            <span className="block text-xs text-muted">{projectName(ticket.project_id)}</span>
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              onChange(null)
              setQuery('')
            }}
          >
            Changer
          </Button>
        </div>
      </div>
    )
  }
  return (
    <div className="space-y-2">
      <Input
        label="Ticket"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          onTouch?.()
        }}
        placeholder="Rechercher par n° ou titre (ex. 1628)"
        autoComplete="off"
        error={error}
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
                  onChange(t)
                  onTouch?.()
                }}
                className="flex w-full items-start gap-2 px-3 py-2 text-left text-sm hover:bg-page focus-visible:bg-page"
              >
                <Search className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <strong>#{t.ticket_number}</strong> · {t.title}
                  <span className="block text-xs text-muted">{projectName(t.project_id)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Clients déjà saisis par la personne (suggestions du champ « Client »), chargés à l'ouverture du panneau. */
export function useClientSuggestions(open: boolean): string[] {
  const [suggestions, setSuggestions] = useState<string[]>([])
  useEffect(() => {
    if (!open) return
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
  return suggestions
}

export function ClientField({ value, onChange, suggestions }: { value: string; onChange: (v: string) => void; suggestions: string[] }) {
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

/** « Facturable au client » : Oui / Non. */
export function BillableField({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <fieldset className="min-w-0 rounded-card bg-page p-4">
      <legend className="sr-only">Facturable au client</legend>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-heading">Facturable au client</p>
          <p className="text-xs text-muted">Sert aux exports et à la répartition.</p>
        </div>
        <div className="inline-flex rounded-button bg-neutral-soft p-1" role="radiogroup" aria-label="Facturable au client">
          {([true, false] as const).map((v) => (
            <label key={String(v)} className={cx('cursor-pointer rounded-field px-4 py-1.5 text-sm font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-periwinkle-pressed', value === v ? 'bg-surface text-heading shadow-card' : 'text-muted')}>
              <input type="radio" name="billable" checked={value === v} onChange={() => onChange(v)} className="sr-only" />
              {v ? 'Oui' : 'Non'}
            </label>
          ))}
        </div>
      </div>
    </fieldset>
  )
}
