import { useCallback, useEffect, useRef, useState } from 'react'
import { frenchError } from '../../lib/errors'
import { supabase } from '../../lib/supabase'
import { TIME_COLUMNS } from '../../lib/timesheet'
import type { TimeEntry, TimesheetProject } from '../../types'
import type { TicketOption } from './EntryFields'

/** Les saisies de la personne pour la période affichée, ses projets et les noms des tickets concernés. */
export function useTimesheetData(userId: string, from: string, to: string) {
  const [projects, setProjects] = useState<TimesheetProject[]>([])
  const [entries, setEntries] = useState<TimeEntry[]>([])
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
    const { data } = await supabase.from('tickets').select('id, ticket_number, title').in('id', wanted)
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
    const [projectsRes, entriesRes] = await Promise.all([
      supabase.rpc('list_timesheet_projects'),
      supabase.from('time_entries').select(TIME_COLUMNS).eq('user_id', userId).gte('work_date', from).lte('work_date', to),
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
    setLoading(false)
    void rememberTickets([...new Set(list.map((e) => e.ticket_id).filter((t): t is string => !!t))])
  }, [userId, from, to, rememberTickets])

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

  return { projects, entries, ticketLabels, loading, error, load, applySaved, applyDeleted, addTickets }
}

export type TimesheetData = ReturnType<typeof useTimesheetData>
