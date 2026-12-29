// Edge Function « send-email »
// Envoie les e-mails de KBoard (via l'adaptateur de _shared/email.ts, aujourd'hui Resend).
//
// Quatre sortes d'e-mails (champ `kind`) :
//  - accuse_reception  : accusé de réception au demandeur d'une demande helpdesk.
//                        Appel SERVEUR seulement (clé secrète, depuis submit-helpdesk).
//  - reponse_demandeur : réponse de l'équipe au demandeur. Appelée depuis la fiche ticket par une
//                        super admin ou un membre du projet. La fonction enregistre aussi la réponse
//                        dans le fil du ticket (badge « Envoyé par e-mail »).
//  - assignation       : prévient la personne assignée à un ticket (super admin ou membre du projet).
//  - mention           : prévient les personnes mentionnées dans une note interne (appelée par l'auteur de la note).
//                        Le texte de la note n'est jamais dans l'e-mail : il reste dans KBoard.
//
// Sécurité : le destinataire n'est JAMAIS fourni par le navigateur. Il est relu en base
// (adresse du demandeur du ticket, ou profil de la personne assignée) : la fonction ne peut donc
// pas servir à envoyer un message à une adresse quelconque.
// Un envoi qui échoue ne bloque rien : l'échec est écrit dans email_logs.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { getEmailProvider, headerSafe, renderEmail, type EmailMessage } from '../_shared/email.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PRIORITY_LABELS: Record<string, string> = { basse: 'Basse', normale: 'Normale', haute: 'Haute', urgente: 'Urgente' }
const MAX_REPLY_LENGTH = 5000

type Kind = 'accuse_reception' | 'reponse_demandeur' | 'assignation' | 'mention'

interface TicketRow {
  id: string
  ticket_number: number
  title: string
  project_id: string
  source: string
  priority: string
  requester_name: string | null
  requester_email: string | null
  assignee_id: string | null
  created_at: string
}

/** Adresse du site pour les liens du message : variable APP_URL, sinon l'origine de la requête si elle est reconnue. */
function appBaseUrl(req: Request): string | null {
  const fromEnv = Deno.env.get('APP_URL')
  const candidate = fromEnv ?? req.headers.get('Origin')
  if (!candidate) return null
  try {
    const u = new URL(candidate)
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1'
    const known = fromEnv ? true : u.hostname.endsWith('.vercel.app') || u.hostname === 'kwark.education' || u.hostname.endsWith('.kwark.education')
    if (u.protocol !== 'https:' && !local) return null
    if (!known && !local) return null
    return u.origin
  } catch {
    return null
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceKey = getServiceKey()
  if (!supabaseUrl || !serviceKey) return json(500, { error: 'Le service d’envoi est momentanément indisponible.' })
  const admin: SupabaseClient = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } })

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json(400, { error: 'Requête invalide.' })
  }
  const kind = body.kind as Kind
  const ticketId = typeof body.ticket_id === 'string' ? body.ticket_id : ''
  if (!['accuse_reception', 'reponse_demandeur', 'assignation', 'mention'].includes(kind) || !UUID_RE.test(ticketId)) {
    return json(400, { error: 'Requête invalide.' })
  }

  // ---- Qui appelle ? Le serveur (clé secrète) ou une personne connectée de l'équipe. ----
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  const isServer = token === serviceKey
  let caller: { id: string; name: string; email: string; role: string } | null = null
  if (!isServer) {
    const { data: u } = token ? await admin.auth.getUser(token) : { data: { user: null } }
    if (!u?.user) return json(401, { error: 'Votre session a expiré. Reconnectez-vous.' })
    const { data: p } = await admin.from('profiles').select('full_name, email, role').eq('id', u.user.id).maybeSingle()
    if (!p) return json(403, { error: 'Vous n’avez pas les droits pour faire cette action.' })
    caller = { id: u.user.id, name: p.full_name?.trim() || p.email, email: p.email, role: p.role }
  }

  const { data: ticketData } = await admin
    .from('tickets')
    .select('id, ticket_number, title, project_id, source, priority, requester_name, requester_email, assignee_id, created_at')
    .eq('id', ticketId)
    .maybeSingle()
  const ticket = ticketData as TicketRow | null
  if (!ticket) return json(404, { error: 'Ticket introuvable.' })
  const { data: project } = await admin.from('projects').select('name, status').eq('id', ticket.project_id).maybeSingle()

  if (caller) {
    let allowed = caller.role === 'super_admin'
    if (!allowed && caller.role === 'membre') {
      const { data: m } = await admin.from('project_members').select('user_id').eq('project_id', ticket.project_id).eq('user_id', caller.id).maybeSingle()
      allowed = !!m
    }
    if (!allowed) return json(403, { error: 'Vous n’avez pas les droits pour faire cette action.' })
  }

  const provider = getEmailProvider()
  const logAndSend = async (message: EmailMessage, logKind: Kind) => {
    const result = await provider.send(message)
    await admin.from('email_logs').insert({
      kind: logKind,
      ticket_id: ticket.id,
      to_email: message.to,
      subject: message.subject.slice(0, 250),
      status: result.ok ? 'envoye' : 'echec',
      error: result.ok ? null : (result.error ?? 'Erreur inconnue').slice(0, 500),
      provider: provider.name,
      provider_id: result.id ?? null,
    })
    return result
  }

  // ===================== Accusé de réception (serveur seulement) =====================
  if (kind === 'accuse_reception') {
    if (!isServer) return json(403, { error: 'Vous n’avez pas les droits pour faire cette action.' })
    if (ticket.source !== 'helpdesk' || !ticket.requester_email) return json(200, { ok: true, skipped: 'pas_de_demandeur' })
    const { count } = await admin
      .from('email_logs')
      .select('id', { count: 'exact', head: true })
      .eq('ticket_id', ticket.id)
      .eq('kind', 'accuse_reception')
      .eq('status', 'envoye')
    if ((count ?? 0) > 0) return json(200, { ok: true, skipped: 'deja_envoye' })

    const greeting = ticket.requester_name ? `Bonjour ${ticket.requester_name},` : 'Bonjour,'
    const { text, html } = renderEmail({
      paragraphs: [
        greeting,
        `Nous avons bien reçu votre demande n° ${ticket.ticket_number} « ${ticket.title} »${project?.name ? ` concernant le projet ${project.name}` : ''}.`,
        'Notre équipe va l’examiner et vous répondra par e-mail. Pour toute précision, conservez le numéro de votre demande.',
        'Cordialement,\nL’équipe Kwark Éducation',
      ],
      footer: 'Vous recevez ce message automatique parce qu’une demande a été envoyée avec cette adresse via le helpdesk Kwark Éducation.',
    })
    const result = await logAndSend(
      { to: ticket.requester_email, subject: `Votre demande n° ${ticket.ticket_number} a bien été reçue`, text, html, fromName: 'Kwark Éducation' },
      'accuse_reception',
    )
    return json(200, { ok: true, email_status: result.ok ? 'envoye' : 'echec' })
  }

  if (!caller) return json(403, { error: 'Vous n’avez pas les droits pour faire cette action.' })

  // ===================== Réponse au demandeur =====================
  if (kind === 'reponse_demandeur') {
    const reply = typeof body.body === 'string' ? body.body.trim() : ''
    if (reply.length < 1) return json(400, { error: 'Écrivez un message avant d’envoyer.' })
    if (reply.length > MAX_REPLY_LENGTH) return json(400, { error: `Le message est trop long (${MAX_REPLY_LENGTH} caractères maximum).` })
    if (ticket.source !== 'helpdesk' || !ticket.requester_email) {
      return json(400, { error: 'Ce ticket n’a pas d’adresse e-mail de demandeur : utilisez une note interne.' })
    }
    if (project?.status === 'archive') return json(400, { error: 'Ce projet est archivé : le ticket est en lecture seule.' })

    const { text, html } = renderEmail({
      paragraphs: [reply, `Cordialement,\n${caller.name}\nKwark Éducation`],
      footer: `Vous pouvez répondre directement à ce message. Référence : demande n° ${ticket.ticket_number}.`,
    })
    const result = await logAndSend(
      {
        to: ticket.requester_email,
        subject: `Votre demande n° ${ticket.ticket_number} – ${headerSafe(ticket.title, 150)}`,
        text,
        html,
        replyTo: caller.email,
        fromName: `${caller.name} (Kwark Éducation)`,
      },
      'reponse_demandeur',
    )

    // La réponse est TOUJOURS enregistrée dans le fil, même si l'e-mail n'est pas parti : elle n'est jamais perdue.
    const { data: comment, error: insertError } = await admin
      .from('ticket_comments')
      .insert({
        ticket_id: ticket.id,
        author_id: caller.id,
        body: reply,
        visibility: 'public',
        email_status: result.ok ? 'envoye' : 'echec',
        emailed_to: ticket.requester_email,
      })
      .select('id, ticket_id, author_id, author_name, body, visibility, email_status, emailed_to, created_at, updated_at')
      .single()
    if (insertError) return json(500, { error: 'La réponse n’a pas pu être enregistrée dans le fil. Réessayez.' })

    return json(200, {
      ok: true,
      email_status: result.ok ? 'envoye' : 'echec',
      comment,
      ...(result.ok ? {} : { message: 'La réponse est enregistrée dans le fil, mais l’e-mail n’a pas pu partir. L’échec est noté dans le journal.' }),
    })
  }

  // ===================== Mentions dans une note interne =====================
  if (kind === 'mention') {
    const commentId = typeof body.comment_id === 'string' ? body.comment_id : ''
    if (!UUID_RE.test(commentId)) return json(400, { error: 'Requête invalide.' })
    const { data: note } = await admin
      .from('ticket_comments')
      .select('id, author_id, visibility')
      .eq('id', commentId)
      .eq('ticket_id', ticket.id)
      .maybeSingle()
    if (!note || note.visibility !== 'interne' || note.author_id !== caller.id) {
      return json(403, { error: 'Vous n’avez pas les droits pour faire cette action.' })
    }
    // Marquées « envoyées » d'abord, en une seule opération : deux appels simultanés n'envoient pas deux fois.
    const { data: claimed } = await admin
      .from('comment_mentions')
      .update({ emailed_at: new Date().toISOString() })
      .eq('comment_id', note.id)
      .is('emailed_at', null)
      .neq('user_id', caller.id)
      .select('user_id')
    const ids = (claimed ?? []).map((m) => m.user_id as string)
    if (ids.length === 0) return json(200, { ok: true, sent: 0, failed: 0 })
    const { data: people } = await admin.from('profiles').select('full_name, email, notify_mention_email').in('id', ids)
    const base = appBaseUrl(req)
    let sent = 0
    let failed = 0
    for (const person of people ?? []) {
      if (!person.email || person.notify_mention_email === false) continue
      const { text, html } = renderEmail({
        paragraphs: [
          person.full_name ? `Bonjour ${person.full_name},` : 'Bonjour,',
          `${caller.name} vous a mentionné(e) dans une note interne du ticket n° ${ticket.ticket_number} « ${ticket.title} »${project?.name ? ` (projet ${project.name})` : ''}.`,
        ],
        ...(base ? { action: { label: 'Lire la note', url: `${base}/tickets/${ticket.ticket_number}#commentaire-${note.id}` } } : {}),
        footer: 'Message automatique de KBoard. Vous pouvez désactiver ces e-mails dans « Mon profil ».',
      })
      const result = await logAndSend(
        { to: person.email, subject: `Vous êtes mentionné(e) dans le ticket n° ${ticket.ticket_number} : ${headerSafe(ticket.title, 150)}`, text, html, fromName: 'KBoard' },
        'mention',
      )
      if (result.ok) sent++
      else failed++
    }
    return json(200, { ok: true, sent, failed })
  }

  // ===================== Assignation =====================
  if (!ticket.assignee_id) return json(200, { ok: true, skipped: 'pas_d_assigne' })
  if (ticket.assignee_id === caller.id) return json(200, { ok: true, skipped: 'auto_assignation' })
  const { data: assignee } = await admin.from('profiles').select('full_name, email, notify_assignment_email').eq('id', ticket.assignee_id).maybeSingle()
  if (!assignee?.email) return json(200, { ok: true, skipped: 'assigne_introuvable' })
  // Préférence de la personne (Mon profil) : pas d'e-mail d'assignation. La notification dans l'application existe de toute façon.
  if (assignee.notify_assignment_email === false) return json(200, { ok: true, skipped: 'prefere_sans_email' })

  // Une même assignation ne génère pas plusieurs e-mails en quelques minutes (changements répétés).
  const since = new Date(Date.now() - 10 * 60_000).toISOString()
  const { count: recent } = await admin
    .from('email_logs')
    .select('id', { count: 'exact', head: true })
    .eq('ticket_id', ticket.id)
    .eq('kind', 'assignation')
    .eq('to_email', assignee.email)
    .eq('status', 'envoye')
    .gte('created_at', since)
  if ((recent ?? 0) > 0) return json(200, { ok: true, skipped: 'deja_envoye' })

  const base = appBaseUrl(req)
  const { text, html } = renderEmail({
    paragraphs: [
      assignee.full_name ? `Bonjour ${assignee.full_name},` : 'Bonjour,',
      `${caller.name} vous a assigné le ticket n° ${ticket.ticket_number} « ${ticket.title} »${project?.name ? ` (projet ${project.name})` : ''}.`,
      `Priorité : ${PRIORITY_LABELS[ticket.priority] ?? ticket.priority}.`,
    ],
    ...(base ? { action: { label: 'Ouvrir le ticket', url: `${base}/tickets/${ticket.ticket_number}` } } : {}),
    footer: 'Message automatique de KBoard.',
  })
  const result = await logAndSend(
    { to: assignee.email, subject: `Ticket n° ${ticket.ticket_number} assigné : ${headerSafe(ticket.title, 150)}`, text, html, fromName: 'KBoard' },
    'assignation',
  )
  return json(200, { ok: true, email_status: result.ok ? 'envoye' : 'echec' })
})
