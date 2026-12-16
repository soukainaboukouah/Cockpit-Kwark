// Edge Function « submit-helpdesk »
// Reçoit les demandes du helpdesk public (visiteurs sans compte ou personnes connectées).
//
// - « list_projects » : renvoie le nom des projets actifs (le visiteur ne lit jamais la base).
// - « submit »        : valide les champs, vérifie l'anti-abus, crée le ticket.
// La clé secrète (service role) reste ici, côté serveur : elle est fournie par Supabase
// et n'est jamais envoyée au navigateur. La fonction est publique (pas de connexion exigée) :
// c'est elle qui fait toutes les vérifications.

import { createClient } from 'npm:@supabase/supabase-js@2'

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

const str = (v: unknown) => (typeof v === 'string' ? v : '')

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceKey = getServiceKey()
  if (!supabaseUrl || !serviceKey) {
    return json(500, { error: 'Le service est momentanément indisponible. Réessayez plus tard.' })
  }
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json(400, { error: 'Requête invalide.' })
  }

  // ---- Liste des projets actifs (noms seulement) ----
  if (body.action === 'list_projects') {
    const { data, error } = await admin.rpc('list_helpdesk_projects')
    if (error) return json(500, { error: 'Impossible de charger la liste des projets. Réessayez.' })
    return json(200, { projects: data })
  }

  if (body.action !== 'submit') return json(400, { error: 'Requête invalide.' })

  // ---- Piège anti-robots : ce champ est invisible, seul un robot le remplit. ----
  // On répond « succès » sans rien créer, pour ne pas lui indiquer qu'il a été repéré.
  if (str(body.website).trim() !== '') return json(200, { ok: true, ticket_number: null })

  // ---- Qui écrit ? Une personne connectée (le jeton de session) ou un visiteur. ----
  let requesterId: string | null = null
  let name = str(body.name).trim()
  let email = str(body.email).trim().toLowerCase()
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
  if (token) {
    // Pour un visiteur, ce jeton est la clé publique du site : getUser la refuse, on reste anonyme.
    const { data: caller } = await admin.auth.getUser(token)
    if (caller?.user) {
      const { data: profile } = await admin
        .from('profiles')
        .select('full_name, email')
        .eq('id', caller.user.id)
        .maybeSingle()
      requesterId = caller.user.id
      // Pour une personne connectée, l'identité vient du serveur, pas du formulaire.
      name = profile?.full_name?.trim() || name
      email = (profile?.email ?? caller.user.email ?? email).toLowerCase()
    }
  }

  const projectId = str(body.project_id)
  const title = str(body.title).trim()
  const description = str(body.description).trim()

  // ---- Validation ----
  if (!UUID_RE.test(projectId)) return json(400, { error: 'Choisissez un projet dans la liste.' })
  if (name.length < 1 || name.length > 100) return json(400, { error: 'Indiquez votre nom (100 caractères maximum).' })
  if (!EMAIL_RE.test(email) || email.length > 254) return json(400, { error: 'Indiquez une adresse e-mail valide.' })
  if (title.length < 1 || title.length > 200) return json(400, { error: 'Le titre est obligatoire (200 caractères maximum).' })
  if (description.length > 10000) return json(400, { error: 'La description est trop longue (10 000 caractères maximum).' })
  if (body.consent !== true) return json(400, { error: 'Vous devez accepter l’utilisation de vos données pour envoyer la demande.' })

  // ---- Anti-abus (5 demandes par heure et par e-mail) + création, dans une seule transaction ----
  const { data: ticketNumber, error } = await admin.rpc('create_helpdesk_ticket', {
    p_project_id: projectId,
    p_name: name,
    p_email: email,
    p_title: title,
    p_description: description,
    p_requester_id: requesterId,
  })
  if (error) {
    if (error.message.includes('rate_limit_exceeded')) {
      return json(429, { error: 'Vous avez envoyé trop de demandes en peu de temps. Réessayez dans une heure.' })
    }
    if (error.message.includes('project_unavailable')) {
      return json(400, { error: 'Ce projet n’est plus disponible. Choisissez-en un autre.' })
    }
    if (error.message.includes('invalid_input')) return json(400, { error: 'Certains champs sont invalides.' })
    return json(500, { error: 'Votre demande n’a pas pu être enregistrée. Réessayez dans un instant.' })
  }

  // ---- Tri par l'IA : lancé EN ARRIÈRE-PLAN, sans bloquer ni faire échouer la création du ticket ----
  // Si l'analyse échoue, le ticket existe quand même (il sera simplement marqué « échec »).
  try {
    const { data: created } = await admin.from('tickets').select('id').eq('ticket_number', ticketNumber).maybeSingle()
    if (created?.id) {
      const triage = fetch(`${supabaseUrl}/functions/v1/triage-ticket`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket_id: created.id }),
      }).then((r) => r.text()).catch(() => undefined)
      if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(triage)
    }
  } catch {
    // On ignore : l'analyse est un bonus, la demande est bien enregistrée.
  }

  // ---- Accusé de réception par e-mail : lui aussi en arrière-plan. S'il échoue, la demande existe quand même ----
  // (l'échec est écrit dans email_logs par la fonction send-email).
  try {
    const { data: created } = await admin.from('tickets').select('id').eq('ticket_number', ticketNumber).maybeSingle()
    if (created?.id) {
      const ack = fetch(`${supabaseUrl}/functions/v1/send-email`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'accuse_reception', ticket_id: created.id }),
      }).then((r) => r.text()).catch(() => undefined)
      if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(ack)
    }
  } catch {
    // On ignore : le message de confirmation est un bonus.
  }

  return json(200, { ok: true, ticket_number: ticketNumber })
})
