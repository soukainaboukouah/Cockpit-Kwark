import { notifyAssignment } from './email'
import { supabase } from './supabase'
import { frenchError } from './errors'
import { TICKET_COLUMNS } from './tickets'
import type { Ticket } from '../types'

/**
 * Assigne un ticket (ou retire l'assignation avec `null`). Renvoie le ticket mis à jour.
 * Une personne qui s'assigne elle-même ne reçoit ni notification ni e-mail ; une assignation à quelqu'un d'autre prévient cette personne.
 */
export async function assignTicket(ticket: Ticket, assigneeId: string | null, meId: string | null): Promise<Ticket> {
  const { data, error } = await supabase.from('tickets').update({ assignee_id: assigneeId }).eq('id', ticket.id).select(TICKET_COLUMNS).single()
  if (error) throw new Error(frenchError(error, 'L’assignation n’a pas pu être enregistrée. Réessayez.'))
  if (assigneeId && assigneeId !== meId) void notifyAssignment(ticket.id)
  return data as unknown as Ticket
}
