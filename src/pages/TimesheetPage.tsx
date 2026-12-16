import { CalendarPlus, Check, Clock, Copy, Loader2, Plus, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { ActivityBadge } from '../components/timesheet/ActivityBadge'
import { AddLineDrawer, type TicketOption } from '../components/timesheet/AddLineDrawer'
import { WeekSummary } from '../components/timesheet/WeekSummary'
import { WeekNav } from '../components/timesheet/WeekNav'
import { Alert, Badge, Button, Card, cx, EmptyState, Loader, PageHeader } from '../components/ui'
import { groupOf, type ActivityGroup } from '../lib/activityTypes'
import { frenchError } from '../lib/errors'
import { supabase } from '../lib/supabase'
import {
  addDays,
  cellKey,
  dayLongLabel,
  dayNumberLabel,
  formatHours,
  formatTotal,
  isoWeekNumber,
  isWeekend,
  parseDuration,
  rowOf,
  startOfWeek,
  sumMinutes,
  TIME_COLUMNS,
  toISODate,
  weekdayShort,
  weekDates,
  weekRangeLabel,
  type GridRow,
} from '../lib/timesheet'
import type { TimeEntry, TimesheetProject } from '../types'

interface CellState {
  status: 'saving' | 'error'
  message?: string
}

const timeFmt = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' })

/** « Ma feuille de temps » : grille de la semaine (une ligne par projet, ticket ou activité hors projet). */
export function TimesheetPage() {
  const { profile } = useAuth()
  const userId = profile?.id ?? ''

  const [monday, setMonday] = useState(() => startOfWeek(new Date()))
  const dates = useMemo(() => weekDates(monday), [monday])
  const datesRef = useRef(dates)
  datesRef.current = dates

  const [projects, setProjects] = useState<TimesheetProject[]>([])
  const [entries, setEntries] = useState<TimeEntry[]>([])
  const [ticketLabels, setTicketLabels] = useState<Record<string, TicketOption>>({})
  const [extraRows, setExtraRows] = useState<GridRow[]>([])
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [cells, setCells] = useState<Record<string, CellState>>({})
  const [lastSaved, setLastSaved] = useState<Date | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [copying, setCopying] = useState(false)
  const [group, setGroup] = useState<ActivityGroup | null>(null)
  const requestId = useRef(0)

  const rememberTickets = useCallback(async (ids: string[]) => {
    const missing = ids.filter(Boolean)
    if (missing.length === 0) return
    const { data } = await supabase.from('tickets').select('id, ticket_number, title').in('id', missing)
    if (data && data.length > 0) {
      setTicketLabels((prev) => {
        const next = { ...prev }
        for (const t of data as TicketOption[]) next[t.id] = t
        return next
      })
    }
  }, [])

  const load = useCallback(async () => {
    if (!userId) return
    const id = ++requestId.current
    setError(null)
    setLoading(true)
    const days = weekDates(monday)
    const [projectsRes, entriesRes] = await Promise.all([
      supabase.rpc('list_timesheet_projects'),
      supabase.from('time_entries').select(TIME_COLUMNS).eq('user_id', userId).gte('work_date', days[0]).lte('work_date', days[6]),
    ])
    if (id !== requestId.current) return
    if (projectsRes.error || entriesRes.error) {
      setError(frenchError(projectsRes.error ?? entriesRes.error, 'Impossible de charger votre feuille de temps.'))
      setLoading(false)
      return
    }
    const list = (entriesRes.data ?? []) as TimeEntry[]
    setProjects((projectsRes.data ?? []) as TimesheetProject[])
    setEntries(list)
    setDrafts({})
    setCells({})
    setLoading(false)
    void rememberTickets([...new Set(list.map((e) => e.ticket_id).filter((t): t is string => !!t))])
  }, [userId, monday, rememberTickets])

  useEffect(() => {
    void load()
  }, [load])

  /* ----------------------------- Lignes et totaux ----------------------------- */

  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects])

  const rows = useMemo(() => {
    const map = new Map<string, GridRow>()
    for (const e of entries) {
      const r = rowOf(e)
      map.set(r.key, r)
    }
    for (const r of extraRows) if (!map.has(r.key)) map.set(r.key, r)
    const nameOf = (r: GridRow) => (r.project_id ? (projectById.get(r.project_id)?.name ?? '') : '')
    const ticketNo = (r: GridRow) => (r.ticket_id ? (ticketLabels[r.ticket_id]?.ticket_number ?? 0) : 0)
    return [...map.values()].sort((a, b) => {
      if (!a.project_id !== !b.project_id) return a.project_id ? -1 : 1 // les lignes « Hors projet » à la fin
      if (a.project_id && b.project_id) {
        return nameOf(a).localeCompare(nameOf(b), 'fr') || ticketNo(a) - ticketNo(b)
      }
      return (a.label ?? '').localeCompare(b.label ?? '', 'fr')
    })
  }, [entries, extraRows, projectById, ticketLabels])

  const visibleRows = useMemo(() => (group ? rows.filter((r) => groupOf(r.activity_type) === group) : rows), [rows, group])

  const entryByCell = useMemo(() => {
    const map = new Map<string, TimeEntry>()
    for (const e of entries) map.set(cellKey(rowOf(e).key, e.work_date), e)
    return map
  }, [entries])

  const rowTotals = useMemo(() => {
    const map = new Map<string, number>()
    for (const e of entries) {
      const k = rowOf(e).key
      map.set(k, (map.get(k) ?? 0) + e.duration_minutes)
    }
    return map
  }, [entries])
  const dayTotals = useMemo(() => dates.map((d) => sumMinutes(entries.filter((e) => e.work_date === d))), [entries, dates])
  const weekTotal = sumMinutes(entries)
  const byGroup = useMemo(() => {
    const acc: Record<ActivityGroup, number> = { projets: 0, reunions: 0, autres: 0 }
    for (const e of entries) acc[groupOf(e.activity_type)] += e.duration_minutes
    return acc
  }, [entries])
  const billableTotal = useMemo(() => sumMinutes(entries.filter((e) => e.billable)), [entries])
  const weekdayList = useMemo(() => dates.slice(0, 5).map((iso) => ({ iso, label: `${weekdayShort(iso)} ${dayNumberLabel(iso)}` })), [dates])

  /* -------------------------------- Enregistrement -------------------------------- */

  const setCell = (key: string, state: CellState | null) =>
    setCells((prev) => {
      const next = { ...prev }
      if (state) next[key] = state
      else delete next[key]
      return next
    })

  const clearDraft = (key: string) =>
    setDrafts((prev) => {
      const next = { ...prev }
      delete next[key]
      return next
    })

  /** Enregistre une case quand on la quitte : crée, modifie ou supprime la saisie du jour. */
  async function commit(row: GridRow, date: string, text: string) {
    const key = cellKey(row.key, date)
    const existing = entryByCell.get(key)
    const parsed = parseDuration(text)
    if (parsed.error !== undefined) {
      setCell(key, { status: 'error', message: parsed.error })
      return
    }
    const minutes = parsed.minutes
    if ((existing?.duration_minutes ?? 0) === minutes) {
      clearDraft(key)
      setCell(key, null)
      return
    }
    setCell(key, { status: 'saving' })
    let failure: unknown = null
    let saved: TimeEntry | null = null
    let deletedId: string | null = null
    if (minutes === 0 && existing) {
      const { error: delError } = await supabase.from('time_entries').delete().eq('id', existing.id)
      failure = delError
      deletedId = existing.id
    } else if (existing) {
      const { data, error: upError } = await supabase.from('time_entries').update({ duration_minutes: minutes }).eq('id', existing.id).select(TIME_COLUMNS).single()
      failure = upError
      saved = data as TimeEntry | null
    } else {
      const { data, error: insError } = await supabase
        .from('time_entries')
        .insert({
          project_id: row.project_id,
          ticket_id: row.ticket_id,
          activity_label: row.label,
          work_date: date,
          duration_minutes: minutes,
          activity_type: row.activity_type ?? undefined,
          client: row.client ?? null,
          location: row.location ?? null,
          billable: row.billable ?? false,
        })
        .select(TIME_COLUMNS)
        .single()
      failure = insError
      saved = data as TimeEntry | null
    }
    if (failure) {
      setCell(key, { status: 'error', message: frenchError(failure, 'Cette saisie n’a pas pu être enregistrée. Réessayez.') })
      return
    }
    clearDraft(key)
    setCell(key, null)
    setLastSaved(new Date())
    if (!datesRef.current.includes(date)) return // on a changé de semaine entre-temps
    setEntries((prev) => {
      const rest = prev.filter((e) => e.id !== (deletedId ?? saved?.id))
      return saved ? [...rest, saved] : rest
    })
    // Le total d'une journée a pu changer : si une autre case du même jour attendait à cause des 24 h, elle sera revalidée à sa prochaine saisie.
  }

  /* ----------------------------------- Lignes ----------------------------------- */

  const existingKeys = useMemo(() => new Set(rows.map((r) => r.key)), [rows])

  const addRow = (row: GridRow, tickets: TicketOption[], hours: Record<string, string>) => {
    setExtraRows((prev) => [...prev, row])
    setTicketLabels((prev) => {
      const next = { ...prev }
      for (const t of tickets) next[t.id] = t
      return next
    })
    setAdding(false)
    setNotice(null)
    // Heures saisies dans le panneau : chaque jour est enregistré comme une saisie de la grille.
    for (const d of weekdayList) {
      const text = (hours[d.iso] ?? '').trim()
      if (text) void commit(row, d.iso, text)
    }
  }

  const removeRow = (row: GridRow) => setExtraRows((prev) => prev.filter((r) => r.key !== row.key))

  async function copyPreviousWeek() {
    setCopying(true)
    setNotice(null)
    const prevDays = weekDates(addDays(monday, -7))
    const { data, error: loadError } = await supabase
      .from('time_entries')
      .select(TIME_COLUMNS)
      .eq('user_id', userId)
      .gte('work_date', prevDays[0])
      .lte('work_date', prevDays[6])
    setCopying(false)
    if (loadError) {
      setNotice(frenchError(loadError, 'Impossible de lire la semaine précédente.'))
      return
    }
    const wanted = new Map<string, GridRow>()
    for (const e of (data ?? []) as TimeEntry[]) {
      // Pas de copie des lignes dont le projet est archivé ou n'est plus accessible.
      if (e.project_id && projectById.get(e.project_id)?.status !== 'actif') continue
      const r = rowOf(e)
      wanted.set(r.key, r)
    }
    const fresh = [...wanted.values()].filter((r) => !existingKeys.has(r.key))
    if (fresh.length === 0) {
      setNotice(wanted.size === 0 ? 'La semaine précédente ne contient aucune ligne à copier.' : 'Toutes les lignes de la semaine précédente sont déjà là.')
      return
    }
    setExtraRows((prev) => [...prev, ...fresh])
    void rememberTickets(fresh.map((r) => r.ticket_id).filter((t): t is string => !!t))
    setNotice(`${fresh.length} ${fresh.length > 1 ? 'lignes copiées' : 'ligne copiée'} de la semaine précédente (sans les heures).`)
  }

  /* ------------------------------------ Rendu ------------------------------------ */

  const rowLabel = (r: GridRow): { title: string; sub?: string; archived?: boolean } => {
    if (!r.project_id) return { title: r.label ?? 'Hors projet', sub: 'Hors projet' }
    const p = projectById.get(r.project_id)
    const t = r.ticket_id ? ticketLabels[r.ticket_id] : null
    return {
      title: p?.name ?? 'Projet',
      sub: r.ticket_id ? (t ? `#${t.ticket_number} · ${t.title}` : 'Ticket') : undefined,
      archived: p?.status === 'archive',
    }
  }

  const todayIso = toISODate(new Date())
  const savingCount = Object.values(cells).filter((c) => c.status === 'saving').length
  const errorCount = Object.values(cells).filter((c) => c.status === 'error').length

  const status = (() => {
    if (savingCount > 0) return { icon: <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />, text: 'Enregistrement…', tone: 'text-muted' }
    if (errorCount > 0) return { icon: <X className="h-4 w-4" aria-hidden="true" />, text: `${errorCount} saisie${errorCount > 1 ? 's' : ''} non enregistrée${errorCount > 1 ? 's' : ''} : corrigez la case signalée.`, tone: 'text-danger-ink' }
    if (lastSaved) return { icon: <Check className="h-4 w-4" aria-hidden="true" />, text: `Enregistré à ${timeFmt.format(lastSaved)}`, tone: 'text-success-ink' }
    return { icon: <Clock className="h-4 w-4" aria-hidden="true" />, text: 'Chaque case s’enregistre quand vous la quittez.', tone: 'text-muted' }
  })()

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ma feuille de temps"
        description="Saisissez vos heures par jour : 1,5 ou 1h30, par pas de 15 minutes."
        actions={
          <>
            <Button variant="secondary" onClick={() => void copyPreviousWeek()} loading={copying} disabled={loading}>
              <Copy className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Copier les lignes de la semaine précédente</span>
              <span className="sm:hidden">Copier la semaine précédente</span>
            </Button>
            <Button onClick={() => setAdding(true)} disabled={loading || !!error}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Ajouter une ligne
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <WeekNav monday={monday} onChange={setMonday} />
        <p aria-live="polite" className={cx('flex items-center gap-1.5 text-sm font-medium', status.tone)}>
          {status.icon}
          {status.text}
        </p>
      </div>

      {notice && <Alert tone="info">{notice}</Alert>}
      {loading && <Loader label="Chargement de votre feuille de temps…" />}
      {error && (
        <div className="space-y-3">
          <Alert tone="error">{error}</Alert>
          <Button variant="secondary" onClick={() => void load()}>
            Réessayer
          </Button>
        </div>
      )}

      {!loading && !error && rows.length === 0 && (
        <EmptyState
          icon={CalendarPlus}
          title="Aucune ligne cette semaine"
          description="Ajoutez un projet, un ticket ou une activité hors projet pour commencer à saisir vos heures, ou reprenez les lignes de la semaine précédente."
          action={
            <Button onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Ajouter une ligne
            </Button>
          }
        />
      )}

      {!loading && !error && rows.length > 0 && <WeekSummary total={weekTotal} byGroup={byGroup} billable={billableTotal} group={group} onGroup={setGroup} />}

      {!loading && !error && rows.length > 0 && visibleRows.length === 0 && (
        <Alert tone="info">Aucune ligne de cette catégorie cette semaine. Cliquez à nouveau sur la catégorie pour tout afficher.</Alert>
      )}

      {!loading && !error && visibleRows.length > 0 && (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[52rem] border-collapse text-sm">
              <caption className="sr-only">Heures saisies par ligne et par jour pour la semaine affichée</caption>
              <thead>
                <tr className="border-b border-line bg-page">
                  <th scope="col" className="sticky left-0 z-10 w-64 min-w-48 bg-page px-4 py-3 text-left text-xs font-semibold tracking-wide text-muted uppercase">
                    Projet / activité
                  </th>
                  {dates.map((d) => (
                    <th
                      key={d}
                      scope="col"
                      className={cx('px-1 py-2 text-center text-xs font-semibold text-muted', d === todayIso && 'bg-periwinkle-soft text-navy')}
                    >
                      <span className="block uppercase">{weekdayShort(d)}</span>
                      <span className="block font-medium normal-case">{dayNumberLabel(d)}</span>
                      {d === todayIso && <span className="sr-only"> (aujourd’hui)</span>}
                    </th>
                  ))}
                  <th scope="col" className="px-4 py-3 text-right text-xs font-semibold tracking-wide text-muted uppercase">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => {
                  const info = rowLabel(row)
                  const total = rowTotals.get(row.key) ?? 0
                  return (
                    <tr key={row.key} className="border-b border-line align-top last:border-b-0">
                      <th scope="row" className="sticky left-0 z-10 bg-white px-4 py-3 text-left font-normal">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-navy [overflow-wrap:anywhere]">{info.title}</p>
                            {info.sub && <p className="mt-0.5 text-xs text-muted [overflow-wrap:anywhere]">{info.sub}</p>}
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <ActivityBadge type={row.activity_type} />
                              {(row.client || row.location) && <span className="text-xs text-muted [overflow-wrap:anywhere]">{[row.client, row.location].filter(Boolean).join(' · ')}</span>}
                              <span className="text-xs text-muted">{row.billable ? 'Facturable' : 'Non facturable'}</span>
                            </div>
                            {info.archived && (
                              <Badge tone="neutral" className="mt-1">
                                Projet archivé
                              </Badge>
                            )}
                          </div>
                          {total === 0 && (
                            <button
                              type="button"
                              onClick={() => removeRow(row)}
                              className="shrink-0 rounded-md p-1 text-muted hover:bg-page hover:text-danger-ink"
                              aria-label={`Retirer la ligne ${info.title}${info.sub && row.project_id ? ` ${info.sub}` : ''}`}
                            >
                              <X className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </th>
                      {dates.map((d) => {
                        const key = cellKey(row.key, d)
                        const entry = entryByCell.get(key)
                        const shown = drafts[key] ?? (entry ? formatHours(entry.duration_minutes) : '')
                        const state = cells[key]
                        const msgId = `msg-${key.replace(/[^a-z0-9]/gi, '')}`
                        return (
                          <td key={d} className={cx('px-1 py-2 align-top', isWeekend(d) && 'bg-page/60', d === todayIso && 'bg-periwinkle-soft/40')}>
                            <input
                              type="text"
                              inputMode="decimal"
                              autoComplete="off"
                              aria-label={`Heures, ${info.title}${info.sub && row.project_id ? ` ${info.sub}` : ''}, ${dayLongLabel(d)}`}
                              aria-invalid={state?.status === 'error' ? true : undefined}
                              aria-describedby={state?.status === 'error' ? msgId : undefined}
                              disabled={info.archived}
                              value={shown}
                              maxLength={8}
                              placeholder="–"
                              onChange={(e) => {
                                setDrafts((prev) => ({ ...prev, [key]: e.target.value }))
                                if (state?.status === 'error') setCell(key, null)
                              }}
                              onBlur={(e) => {
                                if (drafts[key] !== undefined) void commit(row, d, e.target.value)
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  e.currentTarget.blur()
                                }
                              }}
                              className={cx(
                                'block w-full min-w-14 rounded-field border bg-white px-1.5 py-2 text-center text-sm text-ink placeholder:text-placeholder transition-colors hover:border-muted focus:border-periwinkle-pressed disabled:bg-page disabled:text-muted',
                                state?.status === 'error' ? 'border-danger' : 'border-field',
                              )}
                            />
                            {state?.status === 'error' && (
                              <p id={msgId} role="alert" className="mt-1 text-xs font-medium text-danger-ink [overflow-wrap:anywhere]">
                                {state.message}
                              </p>
                            )}
                          </td>
                        )
                      })}
                      <td className="px-4 py-3 text-right font-semibold text-navy tabular-nums">{formatTotal(total)}</td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-divider bg-page">
                  <th scope="row" className="sticky left-0 z-10 bg-page px-4 py-3 text-left text-sm font-bold text-navy">
                    Total
                  </th>
                  {dayTotals.map((t, i) => (
                    <td key={dates[i]} className="px-1 py-3 text-center text-sm font-semibold text-navy tabular-nums">
                      {t === 0 ? <span className="text-muted">–</span> : formatTotal(t)}
                    </td>
                  ))}
                  <td className="px-4 py-3 text-right text-sm font-bold text-navy tabular-nums">{formatTotal(weekTotal)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}

      <AddLineDrawer
        open={adding}
        subtitle={`Semaine ${isoWeekNumber(monday)} · ${weekRangeLabel(monday)}`}
        projects={projects}
        weekdays={weekdayList}
        existingKeys={existingKeys}
        onClose={() => setAdding(false)}
        onAdd={addRow}
      />
    </div>
  )
}
