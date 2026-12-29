import { useCallback, useEffect, useRef, useState } from 'react'
import { frenchError } from '../../lib/errors'
import { supabase } from '../../lib/supabase'
import { TIME_COLUMNS } from '../../lib/timesheet'
import { isLockedStatus, mondayOf, statusOf, WEEK_COLUMNS } from '../../lib/timesheetWeeks'
import { useRealtimeRefresh } from '../../lib/useRealtimeRefresh'
import type { TimeEntry, TimesheetProject, TimesheetWeek } from '../../types'
import type { TicketOption } from './EntryFields'

/** Les saisies de la personne pour la période affichée, ses projets et les noms des tickets concernés. */
export function useTimesheetData(userId: string, from: string, to: string) {
  const [projects, setProjects] = useState<TimesheetProject[]>([])
  const [entries, setEntries] = useState<TimeEntry[]>([])
  const [weeks, setWeeks] = useState<TimesheetWeek[]>([])
  const [ticketLabels, setTicketLabels] = useState<Record<string, TicketOption>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const requestId = useRef(0)
  // Période courante lue au moment de l'enregistrement : une réponse tardive d'une autre semaine ne doit pas s'ajouter à celle-ci.
  const rangeRef = useRef({ from, to })
  rangeRef.current = { from, to }

  const rememberTickets = useCallback(async (ids: string[]) => {
    const wanted = ids.filter(Boolean)
    if (wanted.length === 0) return
    const { data } = await supabase.from('tickets').select('id, ticket_number, title, sprint:sprints(name)').in('id', wanted)
    if (data && data.length > 0) {
      setTicketLabels((prev) => {
        const next = { ...prev }
        for (const t of data as unknown as TicketOption[]) next[t.id] = t
        return next
      })
    }
  }, [])

  // État des semaines affichées (brouillon, soumise…). Suivi en temps réel : une validation verrouille la page ouverte.
  const readWeeks = useCallback(
    () => supabase.from('timesheet_weeks').select(WEEK_COLUMNS).eq('user_id', userId).gte('week_start', mondayOf(from)).lte('week_start', to),
    [userId, from, to],
  )
  const loadWeeks = useCallback(async () => {
    if (!userId) return
    const { data } = await readWeeks()
    if (data && rangeRef.current.from === from) setWeeks(data as TimesheetWeek[])
  }, [userId, readWeeks, from])
  useRealtimeRefresh('mes-semaines', ['timesheet_weeks'], () => void loadWeeks())

  const load = useCallback(async () => {
    if (!userId) return
    const id = ++requestId.current
    setError(null)
    setLoading(true)
    const [projectsRes, entriesRes, weeksRes] = await Promise.all([
      supabase.rpc('list_timesheet_projects'),
      supabase.from('time_entries').select(TIME_COLUMNS).eq('user_id', userId).gte('work_date', from).lte('work_date', to),
      readWeeks(),
    ])
    if (id !== requestId.current) return
    if (projectsRes.error || entriesRes.error || weeksRes.error) {
      setError(frenchError(projectsRes.error ?? entriesRes.error ?? weeksRes.error, 'Impossible de charger votre feuille de temps.'))
      setLoading(false)
      return
    }
    const list = (entriesRes.data ?? []) as TimeEntry[]
    setProjects((projectsRes.data ?? []) as TimesheetProject[])
    setEntries(list)
    setWeeks((weeksRes.data ?? []) as TimesheetWeek[])
    setLoading(false)
    void rememberTickets([...new Set(list.map((e) => e.ticket_id).filter((t): t is string => !!t))])
  }, [userId, from, to, rememberTickets, readWeeks])

  useEffect(() => {
    void load()
  }, [load])

  /** Met à jour la liste locale après un enregistrement (sans tout recharger) ; ignore une saisie hors de la période affichée. */
  const applySaved = useCallback(
    (entry: TimeEntry) => {
      const range = rangeRef.current
      if (entry.work_date >= range.from && entry.work_date <= range.to) {
        setEntries((prev) => [...prev.filter((e) => e.id !== entry.id), entry])
      }
      if (entry.ticket_id) void rememberTickets([entry.ticket_id])
    },
    [rememberTickets],
  )
  const applyDeleted = useCallback((id: string) => setEntries((prev) => prev.filter((e) => e.id !== id)), [])
  const addTickets = useCallback((tickets: TicketOption[]) => {
    setTicketLabels((prev) => {
      const next = { ...prev }
      for (const t of tickets) next[t.id] = t
      return next
    })
  }, [])

  /** État de la semaine qui contient ce jour ; `null` = brouillon. */
  const weekOf = useCallback((iso: string) => weeks.find((w) => w.week_start === mondayOf(iso)) ?? null, [weeks])
  const isLocked = useCallback((iso: string) => isLockedStatus(statusOf(weekOf(iso))), [weekOf])

  return { projects, entries, ticketLabels, loading, error, load, applySaved, applyDeleted, addTickets, weekOf, isLocked, loadWeeks }
}

export type TimesheetData = ReturnType<typeof useTimesheetData>
