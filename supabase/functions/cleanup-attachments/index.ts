// Edge Function « cleanup-attachments »
// Efface de Storage les fichiers du bucket « ticket-attachments » qui n'ont plus de ligne dans ticket_attachments :
// ticket ou note supprimés définitivement, dépôt interrompu. La base ne peut pas effacer un fichier elle-même :
// il faut passer par l'API Storage. Un fichier déposé depuis moins d'une heure n'est jamais touché.
//
// Deux façons de l'appeler : la tâche planifiée pg_cron (chaque nuit, en-tête x-cron-secret), ou une super admin
// connectée (Administration → Automatisations). La liste des fichiers vient toujours de la base, jamais de l'appelant.

import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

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

/** Comparaison en temps constant (évite de deviner le secret par le temps de réponse). */
function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' })

  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = getServiceKey()
  if (!url || !serviceKey) return json(500, { error: 'Le serveur n’est pas configuré.' })
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } })

  // ---- Qui appelle ? La tâche planifiée (secret interne) ou une super admin connectée. ----
  let trigger: 'planifie' | 'manuel' | null = null
  let startedBy: string | null = null
  const cron = req.headers.get('x-cron-secret')
  if (cron) {
    const { data: s } = await admin.from('internal_secrets').select('value').eq('name', 'cron_secret').maybeSingle()
    if (!s || !sameSecret(cron, s.value)) return json(401, { error: 'Accès refusé.' })
    trigger = 'planifie'
  } else {
    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? ''
    const { data: u } = token ? await admin.auth.getUser(token) : { data: { user: null } }
    if (!u?.user) return json(401, { error: 'Votre session a expiré. Reconnectez-vous.' })
    const { data: p } = await admin.from('profiles').select('role').eq('id', u.user.id).maybeSingle()
    if (p?.role !== 'super_admin') return json(403, { error: 'Seules les super admins peuvent lancer cette tâche.' })
    trigger = 'manuel'
    startedBy = u.user.id
  }

  const fail = async (message: string) => {
    await admin.from('automation_runs').insert({ task: 'nettoyage_pieces_jointes', trigger, status: 'echec', result: message, started_by: startedBy })
    return json(500, { error: message })
  }

  let removed = 0
  // Par paquets : la fonction SQL renvoie 1 000 fichiers au plus, l'API en efface 100 à la fois.
  const { data, error } = await admin.rpc('orphan_attachment_files')
  if (error) return await fail('Impossible de lister les fichiers à effacer.')
  const paths = ((data ?? []) as { path: string }[]).map((r) => r.path)
  for (let i = 0; i < paths.length; i += 100) {
    const batch = paths.slice(i, i + 100)
    const { data: done, error: removeError } = await admin.storage.from('ticket-attachments').remove(batch)
    if (removeError) return await fail(`Nettoyage interrompu : ${removed} fichier(s) effacé(s) sur ${paths.length}.`)
    removed += done?.length ?? 0
  }

  const result = removed === 0
    ? 'Aucun fichier à effacer : chaque fichier est rattaché à un ticket.'
    : `${removed} ${removed > 1 ? 'fichiers effacés' : 'fichier effacé'} : le ticket ou la note n’existe plus.`
  await admin.from('automation_runs').insert({ task: 'nettoyage_pieces_jointes', trigger, status: 'ok', result, people_count: removed, started_by: startedBy })
  return json(200, { ok: true, removed, result })
})
