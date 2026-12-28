import { frenchError } from './errors'
import { supabase } from './supabase'
import type { LinkKind, Ticket, TicketLink } from '../types'

/** Une relation vue depuis un ticket : le type de lien et le sens (« sortant » = ce ticket est la source). */
export interface Relation {
  value: string
  kind: LinkKind
  outgoing: boolean
  label: string
}

/** « Lié à » est symétrique : un seul sens est proposé. */
export const RELATIONS: Relation[] = [
  { value: 'bloque', kind: 'bloque', outgoing: true, label: 'Bloque' },
  { value: 'bloque_par', kind: 'bloque', outgoing: false, label: 'Est bloqué par' },
  { value: 'doublon', kind: 'doublon', outgoing: true, label: 'Doublon de' },
  { value: 'doublon_par', kind: 'doublon', outgoing: false, label: 'A pour doublon' },
  { value: 'lie', kind: 'lie', outgoing: true, label: 'Lié à' },
  { value: 'cause', kind: 'cause', outgoing: true, label: 'Cause' },
  { value: 'cause_par', kind: 'cause', outgoing: false, label: 'Est causé par' },
]

/** Le lien tel qu'il se lit depuis le ticket affiché. */
export function readLink(link: TicketLink, ticketId: string): { label: string; other: Ticket; blocking: boolean } {
  const outgoing = link.source.id === ticketId
  const other = outgoing ? link.target : link.source
  const label = RELATIONS.find((r) => r.kind === link.kind && (r.outgoing === outgoing || r.kind === 'lie'))!.label
  // Un blocage mérite l'attention tant que le ticket qui bloque n'est pas terminé.
  return { label, other, blocking: link.kind === 'bloque' && link.source.status !== 'fait' }
}

export async function addLink(ticketId: string, otherId: string, relation: Relation) {
  const [source_id, target_id] = relation.outgoing ? [ticketId, otherId] : [otherId, ticketId]
  const { error } = await supabase.from('ticket_links').insert({ source_id, target_id, kind: relation.kind })
  if (error?.code === '23505') throw new Error('Ces deux tickets ont déjà un lien de ce type.')
  if (error) throw new Error(frenchError(error, 'Le lien n’a pas pu être créé. Réessayez.'))
}

export async function removeLink(id: string) {
  const { error } = await supabase.from('ticket_links').delete().eq('id', id)
  if (error) throw new Error(frenchError(error, 'Le lien n’a pas pu être supprimé. Réessayez.'))
}

export async function restoreLink(link: TicketLink) {
  const { error } = await supabase.from('ticket_links').insert({ source_id: link.source.id, target_id: link.target.id, kind: link.kind })
  if (error) throw new Error(frenchError(error, 'Le lien n’a pas pu être rétabli. Réessayez.'))
}
