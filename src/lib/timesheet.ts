import type { TimeEntry } from '../types'

// Fonctions pures de la feuille de temps : semaines, durées, lignes de la grille.
// (Aucune dépendance : elles se testent directement avec Node.)

export const MINUTES_PER_DAY = 24 * 60
export const MINUTES_STEP = 15

export const TIME_COLUMNS = 'id, user_id, project_id, ticket_id, activity_label, work_date, duration_minutes, comment, activity_type, client, location, billable, start_time, created_at, updated_at'

/* ---------------------------------- Dates ---------------------------------- */

const pad = (n: number) => String(n).padStart(2, '0')

/** Date locale au format AAAA-MM-JJ (jamais d'UTC : une saisie reste sur le jour choisi). */
export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
  return r
}

/** Lundi de la semaine qui contient la date donnée. */
export function startOfWeek(d: Date): Date {
  const day = (d.getDay() + 6) % 7 // lundi = 0
  return addDays(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -day)
}

/** Les 7 jours (lundi → dimanche) de la semaine commençant à `monday`, au format AAAA-MM-JJ. */
export function weekDates(monday: Date): string[] {
  return Array.from({ length: 7 }, (_, i) => toISODate(addDays(monday, i)))
}

/** Numéro de semaine ISO (1 à 53). */
export function isoWeekNumber(d: Date): number {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const dayNum = t.getUTCDay() || 7
  t.setUTCDate(t.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1))
  return Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
}

const dayMonthFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' })
const dayMonthYearFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
const weekdayShortFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' })
const weekdayLongFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })

/** « 14 – 20 déc. 2026 » (ou « 28 déc. – 3 janv. 2027 » à cheval sur deux mois). */
export function weekRangeLabel(monday: Date): string {
  const sunday = addDays(monday, 6)
  const sameMonth = monday.getMonth() === sunday.getMonth() && monday.getFullYear() === sunday.getFullYear()
  return sameMonth
    ? `${monday.getDate()} – ${dayMonthYearFmt.format(sunday)}`
    : `${dayMonthFmt.format(monday)} – ${dayMonthYearFmt.format(sunday)}`
}

export const weekdayShort = (iso: string) => weekdayShortFmt.format(parseISODate(iso)).replace('.', '')
export const dayNumberLabel = (iso: string) => dayMonthFmt.format(parseISODate(iso))
/** « lundi 14 décembre » (pour les libellés lus par les lecteurs d'écran). */
export const dayLongLabel = (iso: string) => weekdayLongFmt.format(parseISODate(iso))
export const isWeekend = (iso: string) => {
  const g = parseISODate(iso).getDay()
  return g === 0 || g === 6
}

/* --------------------------------- Durées ---------------------------------- */

export type DurationResult = { minutes: number; error?: undefined } | { minutes?: undefined; error: string }

const FORMAT_HINT = 'Écrivez des heures, par exemple 1,5 ou 1h30.'

/**
 * Lit une durée saisie à la main : « 1,5 », « 1.5 », « 2 », « 1h30 », « 1h », « 1:30 », « 45 min ».
 * Une case vide ou « 0 » donne 0 (= pas d'heures). Renvoie une erreur en français sinon.
 */
export function parseDuration(input: string, maxMinutes = MINUTES_PER_DAY): DurationResult {
  const text = input.trim().toLowerCase().replace(/\s+/g, ' ')
  if (text === '') return { minutes: 0 }
  let minutes: number
  let m: RegExpMatchArray | null
  if ((m = text.match(/^(\d{1,3})\s?(?:h|:)\s?(\d{1,2})?$/))) {
    const mins = m[2] === undefined ? 0 : Number(m[2])
    if (mins >= 60) return { error: 'Les minutes doivent être entre 0 et 59 (par exemple 1h30).' }
    minutes = Number(m[1]) * 60 + mins
  } else if ((m = text.match(/^(\d{1,4})\s?(?:min|mn|m)$/))) {
    minutes = Number(m[1])
  } else if ((m = text.match(/^(\d{1,3}(?:[.,]\d{1,4})?)\s?h?$/))) {
    minutes = Math.round(Number(m[1].replace(',', '.')) * 60)
  } else {
    return { error: `Format non reconnu. ${FORMAT_HINT}` }
  }
  if (minutes > maxMinutes) return { error: maxMinutes === MINUTES_PER_DAY ? 'Une journée ne peut pas dépasser 24 heures.' : `Au maximum ${formatHours(maxMinutes)} heures.` }
  if (minutes % MINUTES_STEP !== 0) return { error: 'La durée doit être un multiple de 15 minutes (par exemple 0,25 ; 1,5 ou 1h30).' }
  return { minutes }
}

/** Heures en notation française, sans zéros inutiles : 90 → « 1,5 », 480 → « 8 », 15 → « 0,25 ». */
export function formatHours(minutes: number): string {
  if (minutes === 0) return '0'
  const hours = minutes / 60
  return String(Math.round(hours * 100) / 100).replace('.', ',')
}

/** Pour les totaux : « 7,5 h ». */
export const formatTotal = (minutes: number) => `${formatHours(minutes)} h`

/* ----------------------------- Lignes de la grille ----------------------------- */

/** Une ligne de la grille : un projet, un ticket d'un projet, ou « Hors projet » avec un libellé. */
export interface GridRow {
  key: string
  project_id: string | null
  ticket_id: string | null
  label: string | null
  // Lot D : ces quatre informations sont enregistrées avec les heures de la ligne.
  activity_type?: string | null
  client?: string | null
  location?: string | null
  billable?: boolean
}

export function rowKey(project_id: string | null, ticket_id: string | null, label: string | null): string {
  return project_id ? `p:${project_id}:${ticket_id ?? ''}` : `l:${(label ?? '').trim().toLowerCase()}`
}

export function rowOf(e: Pick<TimeEntry, 'project_id' | 'ticket_id' | 'activity_label'> & Partial<Pick<TimeEntry, 'activity_type' | 'client' | 'location' | 'billable'>>): GridRow {
  const label = e.project_id ? null : (e.activity_label ?? '').trim()
  return {
    key: rowKey(e.project_id, e.ticket_id, label),
    project_id: e.project_id,
    ticket_id: e.ticket_id,
    label,
    activity_type: e.activity_type ?? null,
    client: e.client ?? null,
    location: e.location ?? null,
    billable: e.billable ?? false,
  }
}

export const cellKey = (rowKeyValue: string, date: string) => `${rowKeyValue}|${date}`

export function sumMinutes(entries: Iterable<Pick<TimeEntry, 'duration_minutes'>>): number {
  let total = 0
  for (const e of entries) total += e.duration_minutes
  return total
}

/* ------------------------------- Vues jour / semaine / mois ------------------------------- */

export type TimesheetView = 'jour' | 'semaine' | 'mois'
export const TIMESHEET_VIEWS: readonly TimesheetView[] = ['jour', 'semaine', 'mois']
export const isTimesheetView = (v: string | null | undefined): v is TimesheetView => !!v && (TIMESHEET_VIEWS as readonly string[]).includes(v)

/** Date AAAA-MM-JJ valide (le 31 février est refusé) → Date locale, sinon null. */
export function parseValidISODate(text: string | null | undefined): Date | null {
  if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null
  const d = parseISODate(text)
  return toISODate(d) === text ? d : null
}

export const startOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1)

/** Décale d'un nombre de mois en restant dans le mois cible (le 31 janvier + 1 mois = le 28 février). */
export function addMonths(d: Date, n: number): Date {
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1)
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  return new Date(target.getFullYear(), target.getMonth(), Math.min(d.getDate(), last))
}

/** Les semaines (lundi → dimanche) qui couvrent le mois de la date donnée : 4 à 6 lignes de 7 jours. */
export function monthWeeks(d: Date): Date[][] {
  const first = startOfMonth(d)
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0)
  const weeks: Date[][] = []
  for (let monday = startOfWeek(first); monday <= last; monday = addDays(monday, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(monday, i)))
  }
  return weeks
}

/** Période affichée : de quoi charger les saisies (le mois comprend les jours voisins visibles dans le calendrier). */
export function periodRange(view: TimesheetView, d: Date): { from: string; to: string } {
  if (view === 'jour') return { from: toISODate(d), to: toISODate(d) }
  if (view === 'semaine') {
    const days = weekDates(startOfWeek(d))
    return { from: days[0], to: days[6] }
  }
  const weeks = monthWeeks(d)
  return { from: toISODate(weeks[0][0]), to: toISODate(weeks[weeks.length - 1][6]) }
}

/** Période précédente (dir = -1) ou suivante (dir = 1). */
export function shiftPeriod(view: TimesheetView, d: Date, dir: -1 | 1): Date {
  if (view === 'jour') return addDays(d, dir)
  if (view === 'semaine') return addDays(d, 7 * dir)
  return addMonths(d, dir)
}

/** Vrai si la date d'aujourd'hui est dans la période affichée (le bouton « Aujourd'hui » est alors inutile). */
export function periodContainsToday(view: TimesheetView, d: Date, today = new Date()): boolean {
  if (view === 'jour') return toISODate(d) === toISODate(today)
  if (view === 'semaine') return toISODate(startOfWeek(d)) === toISODate(startOfWeek(today))
  return d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth()
}

const monthFmt = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' })
const dayFullFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

/** « décembre 2026 » */
export const monthLabel = (d: Date) => monthFmt.format(d)
/** « lundi 14 décembre 2026 » */
export const dayFullLabel = (d: Date) => dayFullFmt.format(d)

/** Titre de la période : « lundi 14 décembre 2026 », « Semaine 51 · 14 – 20 déc. 2026 », « décembre 2026 ». */
export function periodLabel(view: TimesheetView, d: Date): string {
  if (view === 'jour') return dayFullLabel(d)
  if (view === 'semaine') {
    const monday = startOfWeek(d)
    return `Semaine ${isoWeekNumber(monday)} · ${weekRangeLabel(monday)}`
  }
  return monthLabel(d)
}

/** Objectif d'une journée = objectif de la semaine ÷ 5 (arrondi à la minute). */
export const dailyTargetMinutes = (weeklyMinutes: number) => Math.round(weeklyMinutes / 5)

export type DayStatus = 'complet' | 'partiel' | 'vide' | 'weekend'
export const DAY_STATUS_LABEL: Record<DayStatus, string> = { complet: 'Complet', partiel: 'Partiel', vide: 'Vide', weekend: 'Week-end' }

/** État d'une journée du calendrier : complet (objectif atteint), partiel, vide ; le week-end n'a pas d'objectif. */
export function dayStatus(minutes: number, target: number, iso: string): DayStatus {
  if (isWeekend(iso)) return 'weekend'
  if (minutes <= 0) return 'vide'
  return minutes >= target ? 'complet' : 'partiel'
}

/** Totaux par jour (AAAA-MM-JJ → minutes). */
export function totalsByDate(entries: Iterable<Pick<TimeEntry, 'work_date' | 'duration_minutes'>>): Map<string, number> {
  const map = new Map<string, number>()
  for (const e of entries) map.set(e.work_date, (map.get(e.work_date) ?? 0) + e.duration_minutes)
  return map
}

/* ------------------------------------ Heure de début ------------------------------------ */

/** Lit une heure de début : « 9:30 », « 09h30 », « 9h », « 0930 ». Vide = pas d'heure. Renvoie « HH:MM » ou une erreur en français. */
export function parseTimeOfDay(input: string): { time: string | null; error?: undefined } | { time?: undefined; error: string } {
  const text = input.trim().toLowerCase().replace(/\s+/g, '')
  if (text === '') return { time: null }
  let h: string
  let m: string
  let match: RegExpMatchArray | null
  if ((match = text.match(/^(\d{1,2})[h:](\d{2})?$/))) {
    h = match[1]
    m = match[2] ?? '00'
  } else if ((match = text.match(/^(\d{2})(\d{2})$/))) {
    h = match[1]
    m = match[2]
  } else {
    return { error: 'Écrivez une heure, par exemple 9h30 ou 14:00.' }
  }
  if (Number(h) > 23 || Number(m) > 59) return { error: 'Cette heure n’existe pas : entre 00:00 et 23:59.' }
  return { time: `${h.padStart(2, '0')}:${m}` }
}

/** « 09:30:00 » (valeur de la base) → « 09:30 ». */
export const formatTimeOfDay = (t: string | null | undefined) => (t ? t.slice(0, 5) : '')

/** Ordre dans la journée : par heure de début (celles sans heure à la fin), puis par ordre de saisie. */
export function sortDayEntries<T extends Pick<TimeEntry, 'start_time' | 'created_at'>>(entries: T[]): T[] {
  return [...entries].sort((a, b) => {
    if (!a.start_time !== !b.start_time) return a.start_time ? -1 : 1
    if (a.start_time && b.start_time && a.start_time !== b.start_time) return a.start_time < b.start_time ? -1 : 1
    return a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0
  })
}

/** Période exacte à exporter : comme periodRange, mais le mois s'arrête à ses propres jours (pas les jours voisins du calendrier). */
export function exportRange(view: TimesheetView, d: Date): { from: string; to: string } {
  if (view !== 'mois') return periodRange(view, d)
  return { from: toISODate(startOfMonth(d)), to: toISODate(new Date(d.getFullYear(), d.getMonth() + 1, 0)) }
}

/** Nombre de jours ouvrés (lundi à vendredi) du mois de la date donnée. */
export function weekdaysInMonth(d: Date): number {
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  let n = 0
  for (let day = 1; day <= last; day++) {
    const g = new Date(d.getFullYear(), d.getMonth(), day).getDay()
    if (g !== 0 && g !== 6) n++
  }
  return n
}
