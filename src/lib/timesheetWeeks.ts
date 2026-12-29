import { edgeFunctionError, frenchError } from './errors'
import { supabase } from './supabase'
import { formatDay } from './format'
import { dayFullLabel, isWeekend, parseISODate, startOfWeek, toISODate } from './timesheet'
import type { TimesheetWeek, WeekStatus } from '../types'

export const WEEK_COLUMNS = 'user_id, week_start, status, comment, review_comment, submitted_at, reviewed_at, reviewed_by, reviewer_name, reminded_at'

export const WEEK_STATUS: Record<WeekStatus, { label: string; tone: 'neutral' | 'primary' | 'success' | 'warning' }> = {
  brouillon: { label: 'Non soumise', tone: 'neutral' },
  soumise: { label: 'Soumise', tone: 'primary' },
  a_corriger: { label: 'À corriger', tone: 'warning' },
  validee: { label: 'Validée', tone: 'success' },
}

export const mondayOf = (iso: string) => toISODate(startOfWeek(parseISODate(iso)))
/** Une semaine sans ligne est un brouillon. */
export const statusOf = (w: TimesheetWeek | null | undefined): WeekStatus => w?.status ?? 'brouillon'
export const isLockedStatus = (s: WeekStatus) => s === 'soumise' || s === 'validee'
export const weekName = (monday: string) => `semaine du ${formatDay(monday)}`

/** Jours ouvrés déjà passés (aujourd'hui compris) où il manque des heures. */
export function incompleteDays(perDay: Map<string, number>, dates: string[], dailyTarget: number, today: string): { iso: string; name: string; minutes: number }[] {
  return dates
    .filter((d) => !isWeekend(d) && d <= today && (perDay.get(d) ?? 0) < dailyTarget)
    .map((d) => ({ iso: d, name: dayFullLabel(parseISODate(d)).split(' ')[0], minutes: perDay.get(d) ?? 0 }))
}

export async function submitWeek(monday: string, comment: string): Promise<void> {
  const { error } = await supabase.rpc('submit_timesheet_week', { p_week: monday, p_comment: comment })
  if (error) throw new Error(frenchError(error, 'La semaine n’a pas pu être soumise. Réessayez.'))
}

export async function reviewWeek(userId: string, monday: string, decision: 'validee' | 'a_corriger', comment = ''): Promise<void> {
  const { error } = await supabase.rpc('review_timesheet_week', { p_user: userId, p_week: monday, p_decision: decision, p_comment: comment })
  if (error) throw new Error(frenchError(error, 'La décision n’a pas pu être enregistrée. Réessayez.'))
}

export async function reopenWeek(userId: string, monday: string): Promise<void> {
  const { error } = await supabase.rpc('reopen_timesheet_week', { p_user: userId, p_week: monday })
  if (error) throw new Error(frenchError(error, 'La semaine n’a pas pu être rouverte. Réessayez.'))
}

/** Relance les personnes qui n'ont pas soumis cette semaine (ou une seule, par son e-mail). Renvoie la phrase de résultat. */
export async function remindWeek(monday: string, onlyEmail?: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('timesheet-reminders', { body: { week: monday, ...(onlyEmail ? { only_email: onlyEmail } : {}) } })
  if (error) throw new Error(await edgeFunctionError(error))
  return (data as { result?: string } | null)?.result ?? 'Relance envoyée.'
}
