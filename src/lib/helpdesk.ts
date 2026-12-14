import { FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from '@supabase/supabase-js'
import { supabase } from './supabase'

export interface HelpdeskProject {
  id: string
  name: string
}

export interface HelpdeskRequest {
  project_id: string
  name: string
  email: string
  title: string
  description: string
  consent: boolean
  /** Champ piège anti-robots : toujours vide pour une vraie personne. */
  website: string
}

async function readError(error: unknown): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = await error.context.json()
      if (body?.error) return String(body.error)
    } catch {
      /* corps illisible : message générique ci-dessous */
    }
    return 'Le serveur a refusé la demande. Réessayez.'
  }
  if (error instanceof FunctionsFetchError || error instanceof FunctionsRelayError) {
    return 'Impossible de joindre le serveur. Vérifiez votre connexion internet puis réessayez.'
  }
  return 'Une erreur inattendue est survenue. Réessayez.'
}

/** Projets actifs proposés dans le formulaire (noms seulement) : la liste passe par l'Edge Function. */
export async function fetchHelpdeskProjects(): Promise<HelpdeskProject[]> {
  const { data, error } = await supabase.functions.invoke('submit-helpdesk', { body: { action: 'list_projects' } })
  if (error) throw new Error(await readError(error))
  return (data?.projects ?? []) as HelpdeskProject[]
}

/** Envoie la demande. Renvoie le numéro du ticket (null si le serveur n'en a pas créé : champ piège rempli). */
export async function submitHelpdeskRequest(request: HelpdeskRequest): Promise<number | null> {
  const { data, error } = await supabase.functions.invoke('submit-helpdesk', { body: { action: 'submit', ...request } })
  if (error) throw new Error(await readError(error))
  return (data?.ticket_number as number | null) ?? null
}
