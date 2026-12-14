// Edge Function « invite-user »
// Crée un compte Cockpit Kwark et envoie l'invitation Supabase par e-mail.
//
// - Appelable uniquement par une super admin connectée.
// - Refuse toute adresse qui ne finit pas par @kwark.education.
// - La clé secrète (service role) reste ici, côté serveur : elle n'est jamais
//   envoyée au navigateur. Elle est fournie automatiquement par Supabase.

import { createClient } from 'npm:@supabase/supabase-js@2'

const ALLOWED_DOMAIN = '@kwark.education'
const ROLES = ['super_admin', 'membre', 'collaborateur'] as const
type Role = (typeof ROLES)[number]

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

// Clé secrète : variable historique, sinon nouveau format (JSON de clés secrètes).
function getServiceKey(): string | undefined {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (legacy) return legacy
  const raw = Deno.env.get('SUPABASE_SECRET_KEYS')
  if (!raw) return undefined
  try {
    const keys = JSON.parse(raw) as Record<string, string>
    return keys.default ?? Object.values(keys)[0]
  } catch {
    return undefined
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceKey = getServiceKey()
  if (!supabaseUrl || !serviceKey) {
    return json(500, { error: 'Configuration serveur incomplète. Contactez la personne en charge de l’application.' })
  }
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  // 1. Qui appelle ? Doit être une super admin connectée.
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return json(401, { error: 'Vous devez être connectée pour faire cette action.' })

  const { data: caller, error: callerError } = await admin.auth.getUser(token)
  if (callerError || !caller?.user) {
    return json(401, { error: 'Session expirée. Reconnectez-vous puis réessayez.' })
  }
  const { data: callerProfile } = await admin
    .from('profiles')
    .select('role')
    .eq('id', caller.user.id)
    .maybeSingle()
  if (callerProfile?.role !== 'super_admin') {
    return json(403, { error: 'Seule une super admin peut créer un compte.' })
  }

  // 2. Vérification des données envoyées.
  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json(400, { error: 'Requête invalide.' })
  }

  const fullName = typeof body.full_name === 'string' ? body.full_name.trim() : ''
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const role = body.role as Role
  const projectIds = Array.isArray(body.project_ids) ? body.project_ids : []

  if (!fullName) return json(400, { error: 'Le nom complet est obligatoire.' })
  if (!EMAIL_RE.test(email)) return json(400, { error: 'L’adresse e-mail n’est pas valide.' })
  if (!email.endsWith(ALLOWED_DOMAIN)) {
    return json(400, { error: `Seules les adresses ${ALLOWED_DOMAIN} peuvent avoir un compte Cockpit Kwark.` })
  }
  if (!ROLES.includes(role)) return json(400, { error: 'Le rôle choisi n’est pas valide.' })
  if (!projectIds.every((id) => typeof id === 'string' && UUID_RE.test(id))) {
    return json(400, { error: 'La liste des projets n’est pas valide.' })
  }

  // Page vers laquelle le lien d'invitation renvoie (doit être autorisée dans
  // Supabase > Authentication > URL Configuration).
  const origin = req.headers.get('origin')
  const redirectTo = origin ? `${origin}/choix-mot-de-passe` : undefined

  // 3. Création du compte + envoi de l'invitation.
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { full_name: fullName },
    redirectTo,
  })

  if (inviteError || !invited?.user) {
    const msg = inviteError?.message ?? ''
    const code = (inviteError as { code?: string } | null)?.code ?? ''
    const status = (inviteError as { status?: number } | null)?.status ?? 0
    console.error('inviteUserByEmail', status, code, msg)
    if (code === 'email_exists' || /already (been )?registered|already exists/i.test(msg)) {
      return json(409, { error: 'Un compte existe déjà pour cette adresse e-mail.' })
    }
    if (status === 429 || code === 'over_email_send_rate_limit' || /rate limit/i.test(msg)) {
      return json(429, {
        error: 'Limite d’envoi d’e-mails atteinte. Réessayez plus tard ou configurez un service d’e-mails (SMTP) dans Supabase.',
      })
    }
    return json(500, { error: `L’invitation n’a pas pu être envoyée : ${msg || 'erreur inconnue'}.` })
  }

  const userId = invited.user.id

  // 4. Rôle, nom et projets. En cas d'échec, on annule la création du compte.
  const rollback = async (reason: string) => {
    console.error('rollback', reason)
    await admin.auth.admin.deleteUser(userId)
    return json(500, { error: `Le compte n’a pas pu être finalisé (${reason}). Rien n’a été créé, réessayez.` })
  }

  const { error: profileError } = await admin
    .from('profiles')
    .update({ role, full_name: fullName })
    .eq('id', userId)
  if (profileError) return rollback(profileError.message)

  if (projectIds.length > 0) {
    const { error: membersError } = await admin
      .from('project_members')
      .insert(projectIds.map((project_id) => ({ project_id, user_id: userId })))
    if (membersError) return rollback(membersError.message)
  }

  return json(200, { user_id: userId, email })
})
