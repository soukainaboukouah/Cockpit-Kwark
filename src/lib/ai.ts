import { supabase } from './supabase'
import { edgeFunctionError } from './errors'
import type { TicketPriority } from '../types'

export const AI_CATEGORIES = ['bug', 'question_utilisation', 'evolution', 'acces_compte', 'autre'] as const
export type AiCategory = (typeof AI_CATEGORIES)[number]

export const CATEGORY_LABELS: Record<AiCategory, string> = {
  bug: 'Bug',
  question_utilisation: 'Question d’utilisation',
  evolution: 'Évolution',
  acces_compte: 'Accès / compte',
  autre: 'Autre',
}
export const CATEGORY_OPTIONS = AI_CATEGORIES.map((value) => ({ value, label: CATEGORY_LABELS[value] }))
export const categoryLabel = (c: string | null) => (c && c in CATEGORY_LABELS ? CATEGORY_LABELS[c as AiCategory] : (c ?? ''))

export interface AiSuggestion {
  ai_category: AiCategory | null
  ai_priority: TicketPriority | null
  ai_draft: string | null
  ai_reason: string | null
  ai_status: string | null
}

/** Lit la suggestion complète (brouillon et justification) : réservé à l'équipe du projet. */
export async function getAiSuggestion(ticketId: string): Promise<AiSuggestion | null> {
  const { data, error } = await supabase.rpc('get_ai_suggestion', { p_ticket_id: ticketId })
  if (error) throw error
  return ((data as AiSuggestion[] | null) ?? [])[0] ?? null
}

export async function resolveAiSuggestion(
  ticketId: string,
  action: 'valider' | 'ignorer',
  values?: { category: AiCategory; priority: TicketPriority; draft: string },
) {
  const { error } = await supabase.rpc('resolve_ai_suggestion', {
    p_ticket_id: ticketId,
    p_action: action,
    p_category: values?.category ?? null,
    p_priority: values?.priority ?? null,
    p_draft: values?.draft ?? null,
  })
  if (error) throw error
}

/** Relance l'analyse (super admin ou membre du projet). Renvoie un message d'erreur, ou null si lancée. */
export async function retryTriage(ticketId: string): Promise<string | null> {
  const { error } = await supabase.functions.invoke('triage-ticket', { body: { ticket_id: ticketId } })
  return error ? await edgeFunctionError(error) : null
}
