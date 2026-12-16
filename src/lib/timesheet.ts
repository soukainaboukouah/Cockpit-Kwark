import type { TimeEntry } from '../types'

// Fonctions pures de la feuille de temps : semaines, durées, lignes de la grille.
// (Aucune dépendance : elles se testent directement avec Node.)

export const MINUTES_PER_DAY = 24 * 60
export const MINUTES_STEP = 15

export const TIME_COLUMNS = 'id, user_id, project_id, ticket_id, activity_label, work_date, duration_minutes, comment, activity_type, client, location, billable, created_at, updated_at'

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
