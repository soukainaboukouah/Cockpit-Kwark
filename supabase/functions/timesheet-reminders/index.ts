// Edge Function « timesheet-reminders »
// Relance les personnes qui n'ont pas soumis leur semaine (brouillon ou à corriger), même si leurs heures sont complètes :
// une notification dans la cloche + un e-mail (adaptateur de _shared/email.ts), puis une ligne
// dans automation_runs (journal des automatisations, Administration).
//
// Deux façons de l'appeler :
//  - la tâche planifiée pg_cron (vendredi 16 h, heure de Paris), avec l'en-tête x-cron-secret
//    (secret interne généré en base : table internal_secrets, illisible par l'application) ;
//  - une super admin connectée, depuis Administration → Automatisations → « Lancer maintenant », ou depuis
//    « Validation des feuilles » (`week` = lundi de la semaine affichée, `only_email` = une seule personne).
// Les destinataires sont relus en base (jamais fournis par l'appelant). Un e-mail qui échoue
// n'arrête rien : il est écrit dans email_logs.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { getEmailProvider, headerSafe, renderEmail } from '../_shared/email.ts'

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

const hours = (minutes: number) => `${(minutes / 60).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} h`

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

  // Semaine concernée : celle demandée par une super admin (un lundi, jamais à venir), sinon la semaine en cours à Paris.
  const body = await req.json().catch(() => ({})) as { only_email?: unknown; week?: unknown }
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())
  const monday = new Date(`${today}T12:00:00Z`)
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7))
  const currentWeek = monday.toISOString().slice(0, 10)
  let week = currentWeek
  if (trigger === 'manuel' && body.week !== undefined) {
    const asked = typeof body.week === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.week) ? new Date(`${body.week}T12:00:00Z`) : null
    if (!asked || Number.isNaN(asked.getTime()) || asked.getUTCDay() !== 1 || asked.toISOString().slice(0, 10) > currentWeek) {
      return json(400, { error: 'Semaine inconnue.' })
    }
    week = asked.toISOString().slice(0, 10)
  }
  const weekLabel = week.split('-').reverse().join('/')

  const { data: late, error: lateError } = await admin.rpc('unsubmitted_timesheet_people', { p_week: week })
  if (lateError) {
    await admin.from('automation_runs').insert({
      task: 'relance_feuilles_de_temps', trigger, status: 'echec',
      result: 'Impossible de calculer la liste des retards.', started_by: startedBy,
    })
    return json(500, { error: 'Impossible de calculer la liste des retards.' })
  }
  let people = (late ?? []) as { user_id: string; email: string; full_name: string; minutes: number }[]
  // Facultatif : restreindre la relance à UNE adresse. Cela ne peut que réduire la liste.
  if (typeof body.only_email === 'string' && body.only_email.trim()) {
    const only = body.only_email.trim().toLowerCase()
    people = people.filter((p) => p.email.toLowerCase() === only)
  }

  // Objectif d'heures et préférence d'e-mail de chaque personne (Mon profil).
  const { data: prefRows } = people.length
    ? await admin.from('profiles').select('id, weekly_target_minutes, notify_reminder_email').in('id', people.map((p) => p.user_id))
    : { data: [] as { id: string; weekly_target_minutes: number; notify_reminder_email: boolean }[] }
  const prefs = new Map((prefRows ?? []).map((r) => [r.id, r]))

  const baseUrl = (() => {
    try { return Deno.env.get('APP_URL') ? new URL(Deno.env.get('APP_URL')!).origin : null } catch { return null }
  })()
  const provider = getEmailProvider()
  let sent = 0
  let failed = 0
  let noEmail = 0

  for (const person of people) {
    const firstName = (person.full_name || '').trim().split(/\s+/)[0] || ''
    const pref = prefs.get(person.user_id)
    const target = hours(pref?.weekly_target_minutes ?? 2100)
    const message = `Pensez à soumettre votre semaine du ${weekLabel} (${hours(person.minutes)} saisies sur ${target}).`
    await admin.from('notifications').insert({ user_id: person.user_id, type: 'relance_feuille_de_temps', week_start: week, message })
    // « Relance envoyée … » dans « Validation des feuilles ». Ne touche jamais à l'état de la semaine.
    await admin.from('timesheet_weeks').upsert({ user_id: person.user_id, week_start: week, reminded_at: new Date().toISOString() }, { onConflict: 'user_id,week_start' })
    if (pref && pref.notify_reminder_email === false) {
      noEmail++ // la personne a choisi de ne pas recevoir cet e-mail : la notification dans l'application suffit
      continue
    }

    const subject = 'KBoard : pensez à soumettre votre semaine'
    const { text, html } = renderEmail({
      paragraphs: [
        firstName ? `Bonjour ${headerSafe(firstName, 60)},` : 'Bonjour,',
        `Votre semaine du ${weekLabel} n’est pas encore soumise : ${hours(person.minutes)} saisies sur ${target}.`,
        'Pensez à la compléter si besoin, puis à cliquer sur « Soumettre ma semaine ».',
      ],
      action: baseUrl ? { label: 'Ouvrir ma feuille de temps', url: `${baseUrl}/feuille-de-temps?vue=semaine&date=${week}` } : undefined,
      footer: 'Message de KBoard, envoyé chaque vendredi à 16 h aux personnes qui n’ont pas soumis leur semaine.',
    })
    const result = await provider.send({ to: person.email, subject, text, html })
    await admin.from('email_logs').insert({
      kind: 'relance_feuille_de_temps', to_email: person.email, subject,
      status: result.ok ? 'envoye' : 'echec', error: result.ok ? null : (result.error ?? 'Erreur inconnue').slice(0, 500),
      provider: provider.name, provider_id: result.id ?? null,
    })
    if (result.ok) sent++
    else failed++
  }

  const status = people.length === 0 || failed === 0 ? 'ok' : sent === 0 ? 'echec' : 'partiel'
  const label = people.length === 0
    ? 'Toutes les semaines sont soumises : aucune relance.'
    : `${people.length} ${people.length > 1 ? 'personnes relancées' : 'personne relancée'} : ${sent} e-mail${sent > 1 ? 's' : ''} envoyé${sent > 1 ? 's' : ''}${failed ? `, ${failed} en échec` : ''}${noEmail ? `, ${noEmail} sans e-mail par choix` : ''}.`
  await admin.from('automation_runs').insert({
    task: 'relance_feuilles_de_temps', trigger, status, result: label,
    people_count: people.length, emails_sent: sent, emails_failed: failed, started_by: startedBy,
  })
  return json(200, { ok: true, status, people: people.length, sent, failed, result: label })
})
