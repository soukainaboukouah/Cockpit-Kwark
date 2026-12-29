import { CalendarPlus, Check, ChevronsLeftRight, Clock, Copy, ListPlus, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { groupOf, isActivityType, type ActivityGroup } from '../../lib/activityTypes'
import { frenchError } from '../../lib/errors'
import { supabase } from '../../lib/supabase'
import { WEEKLY_TARGET_MINUTES } from '../../lib/mywork'
import { deleteEntry } from '../../lib/timeEntries'
import { incompleteDays } from '../../lib/timesheetWeeks'
import {
  addDays,
  cellKey,
  dailyTargetMinutes,
  dayLongLabel,
  dayNumberLabel,
  formatHours,
  formatTimeOfDay,
  formatTotal,
  isoWeekNumber,
  isWeekend,
  parseDuration,
  rowOf,
  sortDayEntries,
  sumMinutes,
  TIME_COLUMNS,
  toISODate,
  weekdayShort,
  weekDates,
  weekRangeLabel,
  type GridRow,
} from '../../lib/timesheet'
import type { TimeEntry } from '../../types'
import { Alert, Badge, Button, Card, ConfirmModal, cx, EmptyState, Loader, Modal, useToast } from '../ui'
import { ActivityBadge } from './ActivityBadge'
import { AddLineDrawer } from './AddLineDrawer'
import { EntryDrawer, type EntryPrefill } from './EntryDrawer'
import type { TicketOption } from './EntryFields'
import { timesheetLink } from './useTimesheetPeriod'
import type { TimesheetData } from './useTimesheetData'
import { WeekNotes, WeekStatusBar } from './WeekStatusBar'
import { WeekSummary } from './WeekSummary'

interface CellState {
  status: 'saving' | 'error'
  message?: string
}

const timeFmt = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' })

/** Vue Semaine : grille (une ligne par projet, ticket ou activité hors projet, une colonne par jour). */
export function WeekView({ monday, data }: { monday: Date; data: TimesheetData }) {
  const toast = useToast()
  const { profile } = useAuth()
  const userId = profile?.id ?? ''
  const { projects, entries, ticketLabels, loading, error, load, applySaved, applyDeleted, addTickets, weekOf, isLocked, loadWeeks } = data
  const dates = useMemo(() => weekDates(monday), [monday])

  const [extraRows, setExtraRows] = useState<GridRow[]>([])
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [cells, setCells] = useState<Record<string, CellState>>({})
  const [lastSaved, setLastSaved] = useState<Date | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [copying, setCopying] = useState(false)
  const [group, setGroup] = useState<ActivityGroup | null>(null)
  const [detail, setDetail] = useState<{ row: GridRow; date: string } | null>(null)
  const [drawer, setDrawer] = useState<{ entry: TimeEntry | null; date: string; prefill?: EntryPrefill } | null>(null)
  const [deleting, setDeleting] = useState<TimeEntry | null>(null)
  const startKey = dates[0]
  const week = weekOf(startKey)
  const locked = isLocked(startKey)
  const weeklyTarget = profile?.weekly_target_minutes ?? WEEKLY_TARGET_MINUTES
  const dailyTarget = dailyTargetMinutes(weeklyTarget)
  const [showWeekend, setShowWeekend] = useState(false)

  // Changement de semaine : les saisies en cours et les messages de case ne concernent plus la semaine affichée.
  useEffect(() => {
    setDrafts({})
    setCells({})
    setNotice(null)
    setShowWeekend(false)
  }, [startKey])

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

  // Une case peut contenir plusieurs saisies (même jour, même ligne) : on les regroupe.
  const entriesByCell = useMemo(() => {
    const map = new Map<string, TimeEntry[]>()
    for (const e of entries) {
      const k = cellKey(rowOf(e).key, e.work_date)
      map.set(k, [...(map.get(k) ?? []), e])
    }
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
  const todayIso = toISODate(new Date())
  // Samedi et dimanche tiennent dans une seule colonne, sauf s'ils contiennent des heures ou si on l'ouvre.
  const weekendOpen = showWeekend || dayTotals[5] + dayTotals[6] > 0
  const shownDates = weekendOpen ? dates : dates.slice(0, 5)
  const incomplete = useMemo(
    () => (locked ? [] : incompleteDays(new Map(dates.map((d, i) => [d, dayTotals[i]])), dates, dailyTarget, todayIso)),
    [locked, dates, dayTotals, dailyTarget, todayIso],
  )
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
    if (locked) return
    const key = cellKey(row.key, date)
    const cellEntries = entriesByCell.get(key) ?? []
    if (cellEntries.length > 1) return // plusieurs saisies : on passe par le détail de la case
    const existing = cellEntries[0]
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
    if (deletedId) applyDeleted(deletedId)
    if (saved) applySaved(saved) // ignorée si on a changé de semaine entre-temps
    // Le total d'une journée a pu changer : si une autre case du même jour attendait à cause des 24 h, elle sera revalidée à sa prochaine saisie.
  }

  /* ----------------------------------- Lignes ----------------------------------- */

  const existingKeys = useMemo(() => new Set(rows.map((r) => r.key)), [rows])

  const addRow = (row: GridRow, tickets: TicketOption[], hours: Record<string, string>) => {
    setExtraRows((prev) => [...prev, row])
    addTickets(tickets)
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
    const ids = fresh.map((r) => r.ticket_id).filter((t): t is string => !!t)
    if (ids.length > 0) {
      void supabase
        .from('tickets')
        .select('id, ticket_number, title')
        .in('id', ids)
        .then(({ data: found }) => found && addTickets(found as TicketOption[]))
    }
    setNotice(`${fresh.length} ${fresh.length > 1 ? 'lignes copiées' : 'ligne copiée'} de la semaine précédente (sans les heures).`)
  }

  /* ------------------------------------ Rendu ------------------------------------ */

  const rowLabel = (r: GridRow): { title: string; sub?: string; archived?: boolean } => {
    if (!r.project_id) return { title: r.label ?? 'Hors projet', sub: 'Hors projet' }
    const p = projectById.get(r.project_id)
    const t = r.ticket_id ? ticketLabels[r.ticket_id] : null
    const archived = p?.status === 'archive'
    if (!r.ticket_id) return { title: p?.name ?? 'Projet', archived }
    return { title: t ? `#${t.ticket_number} · ${t.title}` : 'Ticket', sub: [p?.name ?? 'Projet', t?.sprint?.name].filter(Boolean).join(' · '), archived }
  }

  const savingCount = Object.values(cells).filter((c) => c.status === 'saving').length
  const errorCount = Object.values(cells).filter((c) => c.status === 'error').length

  const status = (() => {
    if (savingCount > 0) return { icon: <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />, text: 'Enregistrement…', tone: 'text-muted' }
    if (errorCount > 0) return { icon: <X className="h-4 w-4" aria-hidden="true" />, text: `${errorCount} saisie${errorCount > 1 ? 's' : ''} non enregistrée${errorCount > 1 ? 's' : ''} : corrigez la case signalée.`, tone: 'text-danger-ink' }
    if (lastSaved) return { icon: <Check className="h-4 w-4" aria-hidden="true" />, text: `Enregistré à ${timeFmt.format(lastSaved)}`, tone: 'text-success-ink' }
    return { icon: <Clock className="h-4 w-4" aria-hidden="true" />, text: 'Chaque case s’enregistre quand vous la quittez.', tone: 'text-muted' }
  })()

  return (
    <div className="space-y-4">
      {!loading && !error && (
        <WeekStatusBar
          monday={startKey}
          week={week}
          total={weekTotal}
          target={weeklyTarget}
          dailyTarget={dailyTarget}
          incomplete={incomplete}
          busy={savingCount > 0 || errorCount > 0 || Object.keys(drafts).length > 0}
          future={startKey > todayIso}
          onChanged={loadWeeks}
        />
      )}
      {!locked && <div className="flex flex-wrap items-center justify-between gap-3">
        <p aria-live="polite" className={cx('flex items-center gap-1.5 text-sm font-medium', status.tone)}>
          {status.icon}
          {status.text}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => void copyPreviousWeek()} loading={copying} disabled={loading}>
            <Copy className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Copier les lignes de la semaine précédente</span>
            <span className="sm:hidden">Copier la semaine précédente</span>
          </Button>
        </div>
      </div>}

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
            locked ? undefined : <Button onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Ajouter une ligne
            </Button>
          }
        />
      )}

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
                  <th scope="col" className="sticky left-0 z-10 w-40 min-w-40 sm:w-64 sm:min-w-48 bg-page px-4 py-3 text-left text-xs font-semibold tracking-wide text-muted uppercase">
                    Ticket ou activité
                  </th>
                  {shownDates.map((d) => (
                    <th
                      key={d}
                      scope="col"
                      className={cx('px-1 py-2 text-center text-xs font-semibold text-muted', d === todayIso && 'bg-periwinkle-soft text-heading')}
                    >
                      <Link to={timesheetLink('jour', d)} className="block rounded-field px-1 py-0.5 hover:bg-surface/70 hover:text-heading focus-visible:bg-surface">
                        <span className="block uppercase">{weekdayShort(d)}</span>
                        <span className="block font-medium normal-case">{dayNumberLabel(d)}</span>
                        <span className="sr-only">
                          {d === todayIso ? ' (aujourd’hui)' : ''} : ouvrir la journée
                        </span>
                      </Link>
                    </th>
                  ))}
                  {!weekendOpen && (
                    <th scope="col" className="px-1 py-2 text-center text-xs font-semibold text-muted">
                      <button type="button" onClick={() => setShowWeekend(true)} title="Afficher samedi et dimanche" className="inline-flex items-center gap-1 rounded-field px-2 py-1.5 whitespace-nowrap hover:bg-surface hover:text-heading">
                        Sam · Dim
                        <ChevronsLeftRight className="size-3.5" aria-hidden="true" />
                        <span className="sr-only"> : afficher les deux jours</span>
                      </button>
                    </th>
                  )}
                  <th scope="col" className="right-0 z-10 border-l border-line whitespace-nowrap sm:sticky bg-page px-4 py-3 text-right text-xs font-semibold tracking-wide text-muted uppercase">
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
                      <th scope="row" className="sticky left-0 z-10 bg-surface px-4 py-3 text-left font-normal">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-heading [overflow-wrap:anywhere]">{info.title}</p>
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
                          {total === 0 && !locked && (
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
                      {shownDates.map((d) => {
                        const key = cellKey(row.key, d)
                        const cellEntries = entriesByCell.get(key) ?? []
                        const entry = cellEntries[0]
                        const cellTotal = sumMinutes(cellEntries)
                        const lineName = `${info.title}${info.sub && row.project_id ? ` ${info.sub}` : ''}`
                        const shown = drafts[key] ?? (entry ? formatHours(entry.duration_minutes) : '')
                        const state = cells[key]
                        const msgId = `msg-${key.replace(/[^a-z0-9]/gi, '')}`
                        return (
                          <td key={d} className={cx('px-1 py-2 align-top', isWeekend(d) && 'bg-page/60', d === todayIso && 'bg-periwinkle-soft/40')}>
                            {cellEntries.length > 1 ? (
                              <button
                                type="button"
                                onClick={() => setDetail({ row, date: d })}
                                aria-label={`Détail des ${cellEntries.length} saisies, ${lineName}, ${dayLongLabel(d)} : ${formatHours(cellTotal)} h au total`}
                                className="flex min-h-10 w-full min-w-14 items-center justify-center gap-1 rounded-field border border-field bg-page px-1.5 py-2 text-sm font-semibold text-heading tabular-nums hover:border-muted focus-visible:border-periwinkle-pressed"
                              >
                                {formatHours(cellTotal)}
                                <ListPlus className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                              </button>
                            ) : locked ? (
                              <p className={cx('py-2 text-center text-sm tabular-nums', entry ? 'font-semibold text-heading' : 'text-muted')}>{entry ? formatHours(entry.duration_minutes) : '–'}</p>
                            ) : (
                            <input
                              type="text"
                              inputMode="decimal"
                              autoComplete="off"
                              aria-label={`Heures, ${lineName}, ${dayLongLabel(d)}`}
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
                                'block w-full min-w-14 rounded-field border bg-surface px-1.5 py-2 text-center text-sm text-ink placeholder:text-placeholder transition-colors hover:border-muted focus:border-periwinkle-pressed disabled:bg-page disabled:text-muted',
                                state?.status === 'error' ? 'border-danger' : 'border-field',
                              )}
                            />
                            )}
                            {state?.status === 'error' && (
                              <p id={msgId} role="alert" className="mt-1 text-xs font-medium text-danger-ink [overflow-wrap:anywhere]">
                                {state.message}
                              </p>
                            )}
                          </td>
                        )
                      })}
                      {!weekendOpen && <td className="px-1 py-4 text-center text-muted">–</td>}
                      <td className="right-0 z-10 border-l border-line whitespace-nowrap sm:sticky bg-surface px-4 py-3 text-right font-semibold text-heading tabular-nums">{formatTotal(total)}</td>
                    </tr>
                  )
                })}
                {!locked && (
                  <tr>
                    <td colSpan={shownDates.length + (weekendOpen ? 2 : 3)} className="px-4 py-3">
                      <button type="button" onClick={() => setAdding(true)} className="sticky left-4 inline-flex items-center gap-1.5 rounded-field text-sm font-semibold text-periwinkle-pressed hover:underline">
                        <Plus className="size-4" aria-hidden="true" />
                        Ajouter une ligne (ticket ou activité)
                      </button>
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="border-t border-divider bg-page">
                  <th scope="row" className="sticky left-0 z-10 bg-page px-4 py-3 text-left text-sm font-bold text-heading">
                    Total du jour
                  </th>
                  {shownDates.map((d, i) => {
                    const short = incomplete.some((x) => x.iso === d)
                    return (
                      <td key={d} className={cx('px-1 py-3 text-center text-sm font-semibold tabular-nums', short ? 'text-warning-ink' : dayTotals[i] === 0 ? 'text-muted' : 'text-heading')}>
                        {dayTotals[i] === 0 ? '–' : formatTotal(dayTotals[i])}
                        {short && <span className="block text-[11px] font-medium">incomplet</span>}
                      </td>
                    )
                  })}
                  {!weekendOpen && <td className="px-1 py-3 text-center text-sm text-muted">–</td>}
                  <td className="right-0 z-10 border-l border-line whitespace-nowrap sm:sticky bg-page px-4 py-3 text-right text-sm font-bold text-heading tabular-nums">{formatTotal(weekTotal)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}

      {!loading && !error && rows.length > 0 && !locked && <WeekNotes incomplete={incomplete} dailyTarget={dailyTarget} />}
      {!loading && !error && rows.length > 0 && <WeekSummary total={weekTotal} byGroup={byGroup} billable={billableTotal} group={group} onGroup={setGroup} />}

      <AddLineDrawer
        open={adding}
        subtitle={`Semaine ${isoWeekNumber(monday)} · ${weekRangeLabel(monday)}`}
        projects={projects}
        weekdays={weekdayList}
        existingKeys={existingKeys}
        onClose={() => setAdding(false)}
        onAdd={addRow}
      />

      <CellDetail
        open={detail !== null && drawer === null && deleting === null}
        title={detail ? `${rowLabel(detail.row).title} · ${dayLongLabel(detail.date)}` : ''}
        entries={detail ? (entriesByCell.get(cellKey(detail.row.key, detail.date)) ?? []) : []}
        locked={locked}
        onClose={() => setDetail(null)}
        onAdd={() => detail && setDrawer({ entry: null, date: detail.date, prefill: prefillOf(detail.row, ticketLabels) })}
        onEdit={(entry) => setDrawer({ entry, date: entry.work_date })}
        onDelete={setDeleting}
      />

      <EntryDrawer
        open={drawer !== null}
        date={drawer?.date ?? dates[0]}
        entry={drawer?.entry}
        prefill={drawer?.prefill}
        projects={projects}
        ticketLabels={ticketLabels}
        onClose={() => setDrawer(null)}
        onSaved={(saved, mode) => {
          applySaved(saved)
          setDrawer(null)
          setLastSaved(new Date())
          toast.success(mode === 'edit' ? 'Saisie modifiée.' : `${formatTotal(saved.duration_minutes)} ajoutées.`)
        }}
      />

      <ConfirmModal
        open={deleting !== null}
        title="Supprimer cette saisie ?"
        confirmLabel="Supprimer"
        danger
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return
          const failure = await deleteEntry(deleting.id)
          if (failure) throw new Error(failure)
          applyDeleted(deleting.id)
          setLastSaved(new Date())
          toast.success('Saisie supprimée.')
        }}
      >
        {deleting ? <p>{formatTotal(deleting.duration_minutes)} le {dayLongLabel(deleting.work_date)}. Cette action ne peut pas être annulée.</p> : null}
      </ConfirmModal>
    </div>
  )
}

/** Valeurs de départ d'une nouvelle saisie dans la même ligne que la case ouverte. */
function prefillOf(row: GridRow, ticketLabels: Record<string, TicketOption>): EntryPrefill {
  const t = row.ticket_id ? ticketLabels[row.ticket_id] : null
  return {
    type: row.activity_type && isActivityType(row.activity_type) ? row.activity_type : row.ticket_id ? 'ticket' : row.project_id ? 'projet' : 'tache',
    ticket: row.ticket_id && row.project_id ? { id: row.ticket_id, ticket_number: t?.ticket_number ?? 0, title: t?.title ?? 'Ticket', project_id: row.project_id } : null,
    projectId: row.ticket_id ? '' : (row.project_id ?? ''),
    label: row.label ?? '',
    client: row.client ?? '',
    location: row.location ?? '',
    billable: row.billable ?? false,
  }
}

/** Détail d'une case qui contient plusieurs saisies : la liste, avec modifier, supprimer et « + Ajouter ». */
function CellDetail({
  open,
  title,
  entries,
  locked,
  onClose,
  onAdd,
  onEdit,
  onDelete,
}: {
  open: boolean
  title: string
  entries: TimeEntry[]
  locked: boolean
  onClose: () => void
  onAdd: () => void
  onEdit: (e: TimeEntry) => void
  onDelete: (e: TimeEntry) => void
}) {
  const sorted = sortDayEntries(entries)
  return (
    <Modal title={title || 'Détail de la case'} open={open} onClose={onClose}>
      {sorted.length === 0 ? (
        <p className="text-sm text-muted">Il n’y a plus de saisie dans cette case.</p>
      ) : (
        <ul aria-label="Saisies de la case" className="divide-y divide-line rounded-field border border-line">
          {sorted.map((e) => (
            <li key={e.id} className="flex flex-wrap items-start gap-x-3 gap-y-2 px-3 py-2.5">
              <div className="min-w-0 flex-1 basis-40">
                <p className="text-sm font-bold text-heading tabular-nums">
                  {formatTotal(e.duration_minutes)}
                  <span className="ml-2 text-xs font-normal text-muted">{e.start_time ? `dès ${formatTimeOfDay(e.start_time)}` : 'sans heure de début'}</span>
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <ActivityBadge type={e.activity_type} />
                  {e.billable && <Badge tone="success">Facturable</Badge>}
                </div>
                {e.comment && <p className="mt-1 text-sm text-ink [overflow-wrap:anywhere]">{e.comment}</p>}
              </div>
              {!locked && <div className="flex shrink-0 items-center gap-1">
                <Button variant="ghost" size="sm" onClick={() => onEdit(e)} aria-label={`Modifier la saisie de ${formatHours(e.duration_minutes)} h`}>
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button variant="ghost" size="sm" onClick={() => onDelete(e)} aria-label={`Supprimer la saisie de ${formatHours(e.duration_minutes)} h`}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-heading">Total : {formatTotal(sumMinutes(sorted))}</p>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onClose}>
            Fermer
          </Button>
          {!locked && (
            <Button onClick={onAdd}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Ajouter
            </Button>
          )}
        </div>
      </div>
    </Modal>
  )
}
