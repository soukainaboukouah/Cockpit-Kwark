import { frenchError } from './errors'
import { supabase } from './supabase'

export interface TrashedTicket {
  id: string
  ticket_number: number
  title: string
  project_id: string
  project_name: string
  deleted_at: string
  deleted_by_name: string | null
  days_left: number
}

/** Les droits sont vérifiés par la base (fonctions SQL) : l'application ne fait qu'afficher le résultat. */
async function call(name: 'trash_ticket' | 'restore_ticket' | 'purge_ticket', id: string, fallback: string) {
  const { error } = await supabase.rpc(name, { p_ticket_id: id })
  if (error) throw new Error(frenchError(error, fallback))
}

export const trashTicket = (id: string) => call('trash_ticket', id, 'Le ticket n’a pas pu être supprimé. Réessayez.')
export const restoreTicket = (id: string) => call('restore_ticket', id, 'Le ticket n’a pas pu être restauré. Réessayez.')
export const purgeTicket = (id: string) => call('purge_ticket', id, 'Le ticket n’a pas pu être supprimé définitivement. Réessayez.')

export async function listTrash(): Promise<TrashedTicket[]> {
  const { data, error } = await supabase.rpc('list_trash')
  if (error) throw new Error(frenchError(error, 'Impossible de charger la corbeille.'))
  return data as unknown as TrashedTicket[]
}
