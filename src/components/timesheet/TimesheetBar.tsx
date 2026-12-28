import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { parseISODate, periodContainsToday, periodLabel, shiftPeriod, toISODate, TIMESHEET_VIEWS, type TimesheetView } from '../../lib/timesheet'
import { Button, DatePicker, Tabs } from '../ui'

const VIEW_LABEL: Record<TimesheetView, string> = { jour: 'Jour', semaine: 'Semaine', mois: 'Mois' }
const UNIT: Record<TimesheetView, { prev: string; next: string }> = {
  // Le nom accessible commence par le texte visible (« Précédent », « Suivant ») : exigence WCAG 2.5.3.
  jour: { prev: 'Précédent : jour', next: 'Suivant : jour' },
  semaine: { prev: 'Précédent : semaine', next: 'Suivant : semaine' },
  mois: { prev: 'Précédent : mois', next: 'Suivant : mois' },
}

export const VIEW_TAB_PREFIX = 'vue-temps'

/**
 * Barre commune aux trois vues : bascule Jour / Semaine / Mois, précédent / Aujourd'hui / suivant,
 * calendrier pour aller à une date, et titre de la période affichée.
 */
export function TimesheetBar({ view, date, onView, onDate }: { view: TimesheetView; date: Date; onView: (v: TimesheetView) => void; onDate: (d: Date) => void }) {
  const inCurrent = periodContainsToday(view, date)
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <Tabs
          tabs={TIMESHEET_VIEWS.map((v) => ({ id: v, label: VIEW_LABEL[v] }))}
          value={view}
          onChange={onView}
          label="Vue de la feuille de temps"
          idPrefix={VIEW_TAB_PREFIX}
        />
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Navigation dans le temps">
          <Button variant="secondary" onClick={() => onDate(shiftPeriod(view, date, -1))} aria-label={UNIT[view].prev}>
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Précédent</span>
          </Button>
          <Button variant="secondary" onClick={() => onDate(new Date())} disabled={inCurrent}>
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
            Aujourd’hui
          </Button>
          <Button variant="secondary" onClick={() => onDate(shiftPeriod(view, date, 1))} aria-label={UNIT[view].next}>
            <span className="hidden sm:inline">Suivant</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
        <DatePicker label="Aller à une date" hideLabel value={toISODate(date)} onChange={(v) => v && onDate(parseISODate(v))} className="w-44" />
      </div>
      <h2 aria-live="polite" className="text-lg font-bold text-heading first-letter:uppercase">
        {periodLabel(view, date)}
      </h2>
    </div>
  )
}
