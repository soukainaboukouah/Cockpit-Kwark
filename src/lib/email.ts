import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { frenchError } from './errors'
import type { TicketComment } from '../types'

/** Message d'erreur lisible pour un appel à la fonction « send-email ». */
async function emailError(error: unknown): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = await error.context.json()
      if (body?.error) return String(body.error)
    } catch {
      /* corps illisible : message générique ci-dessous */
    }
    return 'Le serveur a refusé l’envoi. Réessayez.'
  }
  return frenchError(error, 'Le service d’envoi d’e-mails est injoignable. Vérifiez votre connexion puis réessayez.')
}

export interface ReplyResult {
  comment: TicketComment
  /** « envoye » : l'e-mail est parti ; « echec » : la réponse est enregistrée dans le fil mais l'e-mail n'est pas parti. */
  emailStatus: 'envoye' | 'echec'
  message?: string
}

/**
 * Envoie une réponse au demandeur par e-mail (via l'Edge Function « send-email ») et l'ajoute au fil du ticket.
 * Le destinataire n'est pas fourni ici : le serveur le relit en base. Lève une erreur au message lisible si rien n'a été fait.
 */
export async function sendReplyToRequester(ticketId: string, body: string): Promise<ReplyResult> {
  const { data, error } = await supabase.functions.invoke('send-email', { body: { kind: 'reponse_demandeur', ticket_id: ticketId, body } })
  if (error) throw new Error(await emailError(error))
  return { comment: data.comment as TicketComment, emailStatus: data.email_status, message: data.message }
}

/**
 * Prévient par e-mail la personne assignée. Ne bloque et ne signale jamais rien : si l'envoi échoue,
 * l'échec est dans le journal des e-mails, et la notification dans l'application existe de toute façon.
 */
export async function notifyAssignment(ticketId: string): Promise<void> {
  try {
    await supabase.functions.invoke('send-email', { body: { kind: 'assignation', ticket_id: ticketId } })
  } catch {
    /* volontairement ignoré */
  }
}

/** Prévient par e-mail les personnes mentionnées dans une note interne. Même principe : jamais bloquant. */
export async function notifyMentions(ticketId: string, commentId: string): Promise<void> {
  try {
    await supabase.functions.invoke('send-email', { body: { kind: 'mention', ticket_id: ticketId, comment_id: commentId } })
  } catch {
    /* volontairement ignoré */
  }
}
