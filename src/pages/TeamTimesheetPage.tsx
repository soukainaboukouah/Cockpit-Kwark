import { Download, Users } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { WeekNav } from '../components/timesheet/WeekNav'
import { Alert, Avatar, Button, Card, cx, EmptyState, Loader, Modal, PageHeader, SelectField } from '../components/ui'
import { buildCsv, downloadCsv } from '../lib/csv'
import { frenchError } from '../lib/errors'
import { supabase } from '../lib/supabase'
import {
  cellKey,
  dayLongLabel,
  dayNumberLabel,
  formatHours,
  formatTotal,
  isWeekend,
  rowOf,
  startOfWeek,
  sumMinutes,
  TIME_COLUMNS,
  weekdayShort,
  weekDates,
  weekRangeLabel,
  type GridRow,
} from '../lib/timesheet'
import type { Profile, TimeEntry } from '../types'

interface ProjectLite {
  id: string
  name: string
}
interface TicketLite {
  id: string
  ticket_number: number
  title: string
}
type PersonLite = Pick<Profile, 'id' | 'full_name' | 'email'>

const ALL = ''
const FREE = '__hors_projet__'

const personName = (p: PersonLite | undefined) => p?.full_name?.trim() || p?.email || 'Personne inconnue'

/** « Feuilles de l'équipe » (super admins) : les heures de tout le monde pour une semaine, en lecture seule. */
export function TeamTimesheetPage() {
  const [monday, setMonday] = useState(() => startOfWeek(new Date()))
  const dates = useMemo(() => weekDates(monday), [monday])
  const [people, setPeople] = useState<PersonLite[]>([])
  const [projects, setProjects] = useState<ProjectLite[]>([])
  const [tickets, setTickets] = useState<Record<string, TicketLite>>({})
  const [entries, setEntries] = useState<TimeEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [personFilter, setPersonFilter] = useState(ALL)
  const [projectFilter, setProjectFilter] = useState(ALL)
  const [detailId, setDetailId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    setLoading(true)
    const days = weekDates(monday)
    const [peopleRes, projectsRes, entriesRes] = await Promise.all([
      supabase.from('profiles').select('id, full_name, email').order('full_name'),
      supabase.from('projects').select('id, name').order('name'),
      supabase.from('time_entries').select(TIME_COLUMNS).gte('work_date', days[0]).lte('work_date', days[6]).order('work_date'),
    ])
    const failure = peopleRes.error ?? projectsRes.error ?? entriesRes.error
    if (failure) {
      setError(frenchError(failure, 'Impossible de charger les feuilles de l’équipe.'))
      setLoading(false)
      return
    }
    const list = (entriesRes.data ?? []) as TimeEntry[]
    const ticketIds = [...new Set(list.map((e) => e.ticket_id).filter((t): t is string => !!t))]
    if (ticketIds.length > 0) {
      const { data } = await supabase.from('tickets').select('id, ticket_number, title').in('id', ticketIds)
      setTickets(Object.fromEntries(((data ?? []) as TicketLite[]).map((t) => [t.id, t])))
    } else {
      setTickets({})
    }
    setPeople((peopleRes.data ?? []) as PersonLite[])
    setProjects((projectsRes.data ?? []) as ProjectLite[])
    setEntries(list)
    setLoading(false)
  }, [monday])

  useEffect(() => {
    void load()
  }, [load])

  const personById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people])
  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects])

  // Filtres : personne et projet (ou « Hors projet »).
  const filtered = useMemo(
    () =>
      entries.filter((e) => {
        if (personFilter && e.user_id !== personFilter) return false
        if (projectFilter === FREE) return e.project_id === null
        if (projectFilter) return e.project_id === projectFilter
        return true
      }),
    [entries, personFilter, projectFilter],
  )

  const rows = useMemo(() => {
    const byPerson = new Map<string, TimeEntry[]>()
    for (const e of filtered) byPerson.set(e.user_id, [...(byPerson.get(e.user_id) ?? []), e])
    // Sans filtre de projet : tout le monde apparaît, même sans heures (on voit qui n'a rien saisi).
    const showEmpty = !projectFilter
    return people
      .filter((p) => (personFilter ? p.id === personFilter : true))
      .filter((p) => showEmpty || byPerson.has(p.id))
      .map((p) => {
        const list = byPerson.get(p.id) ?? []
        const perDay = dates.map((d) => sumMinutes(list.filter((e) => e.work_date === d)))
        return { person: p, entries: list, perDay, total: sumMinutes(list) }
      })
      .sort((a, b) => personName(a.person).localeCompare(personName(b.person), 'fr'))
  }, [filtered, people, dates, personFilter, projectFilter])

  const dayTotals = dates.map((_, i) => rows.reduce((acc, r) => acc + r.perDay[i], 0))
  const weekTotal = rows.reduce((acc, r) => acc + r.total, 0)

  const projectLabel = (e: Pick<TimeEntry, 'project_id' | 'activity_label'>) =>
    e.project_id ? (projectById.get(e.project_id)?.name ?? 'Projet') : 'Hors projet'
  const ticketLabel = (e: Pick<TimeEntry, 'ticket_id'>) => {
    const t = e.ticket_id ? tickets[e.ticket_id] : null
    return t ? `#${t.ticket_number} – ${t.title}` : ''
  }

  function exportCsv() {
    const sorted = [...filtered].sort((a, b) => personName(personById.get(a.user_id)).localeCompare(personName(personById.get(b.user_id)), 'fr') || a.work_date.localeCompare(b.work_date))
    const csv = buildCsv(
      ['Personne', 'E-mail', 'Date', 'Projet', 'Ticket', 'Libellé', 'Durée (h)', 'Commentaire'],
      sorted.map((e) => {
        const p = personById.get(e.user_id)
        return [personName(p), p?.email ?? '', e.work_date, projectLabel(e), ticketLabel(e), e.activity_label ?? '', formatHours(e.duration_minutes), e.comment]
      }),
    )
    downloadCsv(`feuilles-de-temps_${dates[0]}_au_${dates[6]}.csv`, csv)
  }

  const detail = detailId ? rows.find((r) => r.person.id === detailId) : undefined

  return (
    <div className="space-y-6">
      <PageHeader
        title="Feuilles de l’équipe"
        description="Les heures saisies par chaque personne, semaine par semaine. Lecture seule."
        actions={
          <Button onClick={exportCsv} disabled={loading || !!error || filtered.length === 0}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Exporter en CSV
          </Button>
        }
      />

      <div className="flex flex-wrap items-end gap-4">
        <WeekNav monday={monday} onChange={setMonday} />
        <SelectField label="Personne" value={personFilter} onChange={(e) => setPersonFilter(e.target.value)} className="w-full sm:w-56">
          <option value={ALL}>Toute l’équipe</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {personName(p)}
            </option>
          ))}
        </SelectField>
        <SelectField label="Projet" value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} className="w-full sm:w-56">
          <option value={ALL}>Tous les projets</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
          <option value={FREE}>Hors projet</option>
        </SelectField>
      </div>

      {loading && <Loader label="Chargement des feuilles de l’équipe…" />}
      {error && (
        <div className="space-y-3">
          <Alert tone="error">{error}</Alert>
          <Button variant="secondary" onClick={() => void load()}>
            Réessayer
          </Button>
        </div>
      )}

      {!loading && !error && rows.length === 0 && (
        <EmptyState icon={Users} title="Aucune heure à afficher" description="Aucune personne n’a saisi d’heures correspondant à ces filtres pour la semaine du moment." />
      )}

      {!loading && !error && rows.length > 0 && (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[46rem] border-collapse text-sm">
              <caption className="sr-only">Heures par personne et par jour pour la semaine du {weekRangeLabel(monday)}</caption>
              <thead>
                <tr className="border-b border-line bg-page">
                  <th scope="col" className="sticky left-0 z-10 w-64 min-w-48 bg-page px-4 py-3 text-left text-xs font-semibold tracking-wide text-muted uppercase">
                    Personne
                  </th>
                  {dates.map((d) => (
                    <th key={d} scope="col" className="px-1 py-2 text-center text-xs font-semibold text-muted">
                      <span className="block uppercase">{weekdayShort(d)}</span>
                      <span className="block font-medium normal-case">{dayNumberLabel(d)}</span>
                    </th>
                  ))}
                  <th scope="col" className="px-4 py-3 text-right text-xs font-semibold tracking-wide text-muted uppercase">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.person.id} className="border-b border-line last:border-b-0">
                    <th scope="row" className="sticky left-0 z-10 bg-white px-4 py-2.5 text-left font-normal">
                      <button
                        type="button"
                        onClick={() => setDetailId(r.person.id)}
                        disabled={r.entries.length === 0}
                        className="flex w-full min-w-0 items-center gap-3 rounded-md text-left enabled:hover:text-periwinkle-pressed"
                      >
                        <Avatar name={personName(r.person)} size={32} />
                        <span className="min-w-0">
                          {/* Le début du nom accessible est invisible ; le reste est le texte affiché (WCAG « étiquette dans le nom »). */}
                          <span className="sr-only">{r.entries.length > 0 ? 'Voir le détail de ' : 'Aucune heure cette semaine : '}</span>
                          <span className="block truncate font-semibold text-navy">{personName(r.person)}</span>
                          <span className="block truncate text-xs text-muted">{r.person.email}</span>
                        </span>
                      </button>
                    </th>
                    {r.perDay.map((m, i) => (
                      <td key={dates[i]} className={cx('px-1 py-2.5 text-center tabular-nums', isWeekend(dates[i]) && 'bg-page/60', m === 0 && 'text-muted')}>
                        {m === 0 ? '–' : formatHours(m)}
                      </td>
                    ))}
                    <td className={cx('px-4 py-2.5 text-right font-semibold tabular-nums', r.total === 0 ? 'text-muted' : 'text-navy')}>{r.total === 0 ? '–' : formatTotal(r.total)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-divider bg-page">
                  <th scope="row" className="sticky left-0 z-10 bg-page px-4 py-3 text-left text-sm font-bold text-navy">
                    Total de l’équipe
                  </th>
                  {dayTotals.map((t, i) => (
                    <td key={dates[i]} className="px-1 py-3 text-center text-sm font-semibold text-navy tabular-nums">
                      {t === 0 ? <span className="text-muted">–</span> : formatHours(t)}
                    </td>
                  ))}
                  <td className="px-4 py-3 text-right text-sm font-bold text-navy tabular-nums">{formatTotal(weekTotal)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}

      <Modal title={detail ? `Détail : ${personName(detail.person)}` : 'Détail'} open={!!detail} onClose={() => setDetailId(null)}>
        {detail && <PersonDetail dates={dates} entries={detail.entries} projectLabel={projectLabel} ticketLabel={ticketLabel} />}
      </Modal>
    </div>
  )
}

/** Détail d'une personne : une ligne par projet / ticket / activité, avec les heures de chaque jour et les commentaires. */
function PersonDetail({
  dates,
  entries,
  projectLabel,
  ticketLabel,
}: {
  dates: string[]
  entries: TimeEntry[]
  projectLabel: (e: TimeEntry) => string
  ticketLabel: (e: TimeEntry) => string
}) {
  const lines = useMemo(() => {
    const map = new Map<string, { row: GridRow; sample: TimeEntry }>()
    for (const e of entries) {
      const row = rowOf(e)
      if (!map.has(row.key)) map.set(row.key, { row, sample: e })
    }
    return [...map.values()]
  }, [entries])
  const byCell = useMemo(() => new Map(entries.map((e) => [cellKey(rowOf(e).key, e.work_date), e])), [entries])
  const commented = entries.filter((e) => e.comment)

  return (
    <div className="space-y-5">
      <div className="overflow-x-auto rounded-field border border-line" role="region" aria-label="Heures de la semaine" tabIndex={0}>
        <table className="w-full min-w-[34rem] border-collapse text-sm">
          <caption className="sr-only">Heures par ligne et par jour</caption>
          <thead>
            <tr className="border-b border-line bg-page text-xs text-muted">
              <th scope="col" className="px-3 py-2 text-left font-semibold">
                Projet / activité
              </th>
              {dates.map((d) => (
                <th key={d} scope="col" className="px-1 py-2 text-center font-semibold uppercase">
                  {weekdayShort(d)}
                </th>
              ))}
              <th scope="col" className="px-3 py-2 text-right font-semibold">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map(({ row, sample }) => (
              <tr key={row.key} className="border-b border-line last:border-b-0">
                <th scope="row" className="px-3 py-2 text-left font-normal">
                  <span className="block font-semibold text-navy [overflow-wrap:anywhere]">{row.project_id ? projectLabel(sample) : (row.label ?? 'Hors projet')}</span>
                  <span className="block text-xs text-muted [overflow-wrap:anywhere]">{row.project_id ? ticketLabel(sample) : 'Hors projet'}</span>
                </th>
                {dates.map((d) => {
                  const e = byCell.get(cellKey(row.key, d))
                  return (
                    <td key={d} className="px-1 py-2 text-center tabular-nums">
                      {e ? formatHours(e.duration_minutes) : <span className="text-muted">–</span>}
                    </td>
                  )
                })}
                <td className="px-3 py-2 text-right font-semibold text-navy tabular-nums">
                  {formatTotal(sumMinutes(entries.filter((e) => rowOf(e).key === row.key)))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {commented.length > 0 && (
        <div>
          <h3 className="text-sm font-bold text-navy">Commentaires</h3>
          <ul className="mt-2 space-y-2 text-sm">
            {commented.map((e) => (
              <li key={e.id} className="rounded-field bg-page px-3 py-2 [overflow-wrap:anywhere]">
                <span className="font-semibold text-navy">
                  {dayLongLabel(e.work_date)} · {projectLabel(e)} ({formatTotal(e.duration_minutes)})
                </span>
                <br />
                {e.comment}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
