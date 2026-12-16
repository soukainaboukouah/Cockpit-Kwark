import { FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from '@supabase/supabase-js'

/** Traduit les erreurs Supabase les plus courantes en messages clairs, en français. */
export function frenchError(error: unknown, fallback = 'Une erreur inattendue est survenue. Réessayez.'): string {
  if (!error) return fallback
  const raw = error instanceof Error ? error.message : typeof error === 'object' && error && 'message' in error ? String((error as { message: unknown }).message) : String(error)
  const code = typeof error === 'object' && error && 'code' in error ? String((error as { code: unknown }).code) : ''
  const msg = raw.toLowerCase()

  if (msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('load failed')) {
    return 'Impossible de joindre le serveur. Vérifiez votre connexion internet puis réessayez.'
  }
  if (code === 'invalid_credentials' || msg.includes('invalid login credentials')) {
    return 'E-mail ou mot de passe incorrect.'
  }
  if (code === 'email_not_confirmed' || msg.includes('email not confirmed')) {
    return 'Votre compte n’est pas encore activé. Utilisez le lien reçu par e-mail.'
  }
  if (code === 'same_password' || msg.includes('should be different from the old password')) {
    return 'Le nouveau mot de passe doit être différent de l’ancien.'
  }
  if (code === 'weak_password' || msg.includes('password should be')) {
    return 'Ce mot de passe est trop faible. Choisissez-en un plus long ou plus varié.'
  }
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || msg.includes('rate limit') || msg.includes('security purposes')) {
    return 'Trop de tentatives en peu de temps. Patientez quelques minutes puis réessayez.'
  }
  if (code === 'session_not_found' || code === 'session_expired' || msg.includes('auth session missing')) {
    return 'Votre session a expiré. Reconnectez-vous.'
  }
  if (msg.includes('database error saving new user')) {
    return 'Seules les adresses @kwark.education peuvent avoir un compte Cockpit Kwark.'
  }
  if (code === 'user_already_exists' || msg.includes('already registered')) {
    return 'Un compte existe déjà pour cette adresse. Connectez-vous ou demandez un nouveau mot de passe.'
  }
  if (code === 'signup_disabled' || msg.includes('signups not allowed')) {
    return 'L’inscription est fermée pour le moment. Demandez à une super admin de vous créer un compte.'
  }
  if (code === '23505' && msg.includes('projects_name_unique')) {
    return 'Un projet porte déjà ce nom. Choisissez un autre nom.'
  }
  if (code === '23505' && msg.includes('time_entries_one_per_cell')) return 'Cette ligne existe déjà pour ce jour.'
  if (code === '23505') return 'Cette valeur existe déjà.'
  if (code === '42501' || msg.includes('permission denied') || msg.includes('row-level security')) {
    return 'Vous n’avez pas les droits pour faire cette action.'
  }
  // Messages déjà en français venant de la base (ex. « Seule une super admin peut… »).
  if (/[éèàçêô]|seule|impossible|adresse|ticket|projet|maximum/i.test(raw)) return raw
  return fallback
}

/** Lit le message d'erreur renvoyé par une Edge Function. */
export async function edgeFunctionError(error: unknown): Promise<string> {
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
    return 'Impossible de joindre le service de création de comptes. Vérifiez votre connexion, ou que la fonction « invite-user » est bien déployée.'
  }
  return frenchError(error)
}
