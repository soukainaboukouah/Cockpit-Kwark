import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '../ui'
import { addDays, isoWeekNumber, startOfWeek, toISODate, weekRangeLabel } from '../../lib/timesheet'

/** Navigation par semaine : précédente, suivante, « Cette semaine ». Le lundi choisi vient de la page. */
export function WeekNav({ monday, onChange }: { monday: Date; onChange: (monday: Date) => void }) {
  const isCurrent = toISODate(monday) === toISODate(startOfWeek(new Date()))
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Choix de la semaine">
      <Button variant="secondary" size="sm" onClick={() => onChange(addDays(monday, -7))} aria-label="Semaine précédente">
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:inline">Précédente</span>
      </Button>
      <p className="min-w-0 px-1 text-sm font-semibold text-navy" aria-live="polite">
        <span className="text-muted">Semaine {isoWeekNumber(monday)} · </span>
        {weekRangeLabel(monday)}
      </p>
      <Button variant="secondary" size="sm" onClick={() => onChange(addDays(monday, 7))} aria-label="Semaine suivante">
        <span className="hidden sm:inline">Suivante</span>
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </Button>
      <Button variant="ghost" size="sm" onClick={() => onChange(startOfWeek(new Date()))} disabled={isCurrent}>
        <CalendarDays className="h-4 w-4" aria-hidden="true" />
        Cette semaine
      </Button>
    </div>
  )
}
