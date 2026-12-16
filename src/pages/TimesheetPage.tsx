import { Download } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { DayView } from '../components/timesheet/DayView'
import { MonthView } from '../components/timesheet/MonthView'
import { TimesheetBar, VIEW_TAB_PREFIX } from '../components/timesheet/TimesheetBar'
import { useTimesheetData } from '../components/timesheet/useTimesheetData'
import { useTimesheetPeriod } from '../components/timesheet/useTimesheetPeriod'
import { WeekView } from '../components/timesheet/WeekView'
import { Button, PageHeader, useToast } from '../components/ui'
import { downloadCsv } from '../lib/csv'
import { supabase } from '../lib/supabase'
import { exportRange, periodRange, startOfWeek } from '../lib/timesheet'
import { buildMyTimesheetCsv } from '../lib/timesheetCsv'

/**
 * « Ma feuille de temps » : trois vues d'une même barre de navigation (Jour, Semaine, Mois).
 * La vue et la date sont dans l'adresse ; la page charge les saisies de la période affichée et les passe à la vue.
 */
export function TimesheetPage() {
  const { profile } = useAuth()
  const toast = useToast()
  const userId = profile?.id ?? ''
  const { view, date, iso, go } = useTimesheetPeriod(userId)
  const range = periodRange(view, date)
  const data = useTimesheetData(userId, range.from, range.to)
  const [exporting, setExporting] = useState(false)

  const exportBounds = useMemo(() => exportRange(view, date), [view, date])
  const inPeriod = data.entries.filter((e) => e.work_date >= exportBounds.from && e.work_date <= exportBounds.to)

  /** Exporte la période affichée (jour, semaine ou mois), pas davantage. */
  async function exportCsv() {
    setExporting(true)
    // Les noms de tickets arrivent juste après les saisies : on complète ceux qui manqueraient.
    const missing = [...new Set(inPeriod.map((e) => e.ticket_id).filter((t): t is string => !!t && !data.ticketLabels[t]))]
    const labels = { ...data.ticketLabels }
    if (missing.length > 0) {
      const { data: found } = await supabase.from('tickets').select('id, ticket_number, title').in('id', missing)
      for (const t of found ?? []) labels[t.id] = t
    }
    const csv = buildMyTimesheetCsv(
      inPeriod,
      (id) => data.projects.find((p) => p.id === id)?.name ?? 'Projet',
      (id) => (labels[id] ? `#${labels[id].ticket_number} – ${labels[id].title}` : ''),
    )
    downloadCsv(`ma-feuille-de-temps_${exportBounds.from}_au_${exportBounds.to}.csv`, csv)
    setExporting(false)
    toast.success(`Export prêt : ${inPeriod.length} ${inPeriod.length > 1 ? 'saisies' : 'saisie'}.`)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ma feuille de temps"
        description="Saisissez vos heures : 1,5 ou 1h30, par pas de 15 minutes."
        actions={
          <Button variant="secondary" onClick={() => void exportCsv()} loading={exporting} disabled={data.loading || !!data.error || inPeriod.length === 0}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Exporter en CSV
          </Button>
        }
      />

      <TimesheetBar view={view} date={date} onView={(v) => go(v, date)} onDate={(d) => go(view, d)} />

      <div role="tabpanel" id={`${VIEW_TAB_PREFIX}-panel-${view}`} aria-labelledby={`${VIEW_TAB_PREFIX}-${view}`}>
        {view === 'jour' && <DayView iso={iso} data={data} />}
        {view === 'semaine' && <WeekView monday={startOfWeek(date)} data={data} />}
        {view === 'mois' && <MonthView date={date} data={data} />}
      </div>
    </div>
  )
}
