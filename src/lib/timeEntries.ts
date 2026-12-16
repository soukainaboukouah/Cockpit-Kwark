import { frenchError } from './errors'
import { supabase } from './supabase'
import { TIME_COLUMNS } from './timesheet'
import type { TimeEntry } from '../types'

/** Ce qu'on écrit pour une saisie d'heures (l'auteur est toujours la personne connectée : la base l'impose). */
export interface EntryInput {
  project_id: string | null
  ticket_id: string | null
  activity_label: string | null
  work_date: string
  duration_minutes: number
  comment: string
  activity_type: string
  client: string | null
  location: string | null
  billable: boolean
  start_time: string | null
}

export type EntryResult = { entry: TimeEntry; error?: undefined } | { entry?: undefined; error: string }

const FALLBACK = 'Cette saisie n’a pas pu être enregistrée. Réessayez.'

export async function createEntry(input: EntryInput): Promise<EntryResult> {
  const { data, error } = await supabase.from('time_entries').insert(input).select(TIME_COLUMNS).single()
  if (error || !data) return { error: frenchError(error, FALLBACK) }
  return { entry: data as TimeEntry }
}

/** La date d'une saisie ne change pas : on modifie le reste. */
export async function updateEntry(id: string, input: Omit<EntryInput, 'work_date'>): Promise<EntryResult> {
  const { data, error } = await supabase.from('time_entries').update(input).eq('id', id).select(TIME_COLUMNS).single()
  if (error || !data) return { error: frenchError(error, FALLBACK) }
  return { entry: data as TimeEntry }
}

export async function deleteEntry(id: string): Promise<string | null> {
  const { error } = await supabase.from('time_entries').delete().eq('id', id)
  return error ? frenchError(error, 'Cette saisie n’a pas pu être supprimée. Réessayez.') : null
}
