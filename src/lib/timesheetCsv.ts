import { activityLabel } from './activityTypes'
import { buildCsv } from './csv'
import { formatHours, formatTimeOfDay } from './timesheet'
import type { TimeEntry } from '../types'

/** CSV de « Ma feuille de temps » pour la période affichée (séparateur point-virgule, UTF-8 avec BOM : Excel en français). */
export function buildMyTimesheetCsv(
  entries: TimeEntry[],
  projectName: (id: string) => string,
  ticketText: (id: string) => string,
): string {
  const sorted = [...entries].sort((a, b) => a.work_date.localeCompare(b.work_date) || (a.start_time ?? '99').localeCompare(b.start_time ?? '99') || a.created_at.localeCompare(b.created_at))
  return buildCsv(
    ['Date', 'Heure de début', 'Type d’activité', 'Projet', 'Ticket', 'Libellé', 'Client', 'Lieu', 'Facturable', 'Durée (h)', 'Commentaire'],
    sorted.map((e) => [
      e.work_date,
      formatTimeOfDay(e.start_time),
      activityLabel(e.activity_type),
      e.project_id ? projectName(e.project_id) : 'Hors projet',
      e.ticket_id ? ticketText(e.ticket_id) : '',
      e.activity_label ?? '',
      e.client ?? '',
      e.location ?? '',
      e.billable ? 'Oui' : 'Non',
      formatHours(e.duration_minutes),
      e.comment,
    ]),
  )
}
