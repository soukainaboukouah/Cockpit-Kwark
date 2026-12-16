// Envoi d'e-mails : un « adaptateur » séparé du reste du code.
//
// Le reste de l'application ne connaît que l'interface `EmailProvider` (une seule méthode : send).
// Aujourd'hui l'envoi passe par Resend. Pour utiliser plus tard le service d'e-mail de Kwark :
//   1. écrire une classe qui respecte `EmailProvider` (voir `KwarkMailProvider` ci-dessous, à compléter) ;
//   2. la déclarer dans `getEmailProvider` ;
//   3. définir le secret Supabase EMAIL_PROVIDER=kwark.
// Rien d'autre ne change (ni les fonctions, ni les écrans, ni les modèles de messages).
//
// Variables (secrets Supabase, jamais dans le code) :
//   RESEND_API_KEY  clé Resend (obligatoire pour l'envoi avec Resend)
//   EMAIL_FROM      expéditeur, ex. « Cockpit Kwark <support@kwark.education> »
//                   (par défaut l'expéditeur de test de Resend : voir docs/automatisations.md, « Limites »)
//   EMAIL_PROVIDER  « resend » (défaut)

export interface EmailMessage {
  to: string
  subject: string
  /** Version texte (toujours fournie : lecteurs d'écran, clients sans HTML). */
  text: string
  html: string
  /** Adresse à laquelle le demandeur répondra (ex. la personne de l'équipe). */
  replyTo?: string
  /** Nom affiché de l'expéditeur (l'adresse reste celle de EMAIL_FROM). */
  fromName?: string
}

export interface EmailResult {
  ok: boolean
  /** Identifiant du message chez le fournisseur. */
  id?: string
  /** Message technique, écrit dans le journal (jamais montré tel quel à l'utilisateur). */
  error?: string
}

export interface EmailProvider {
  readonly name: string
  send(message: EmailMessage): Promise<EmailResult>
}

const DEFAULT_FROM = 'Cockpit Kwark <onboarding@resend.dev>'

/** Retire retours à la ligne et caractères de contrôle (injection d'en-têtes) d'une valeur d'en-tête. */
export function headerSafe(value: string, max = 200): string {
  // deno-lint-ignore no-control-regex
  return value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max)
}

function buildFrom(fromName?: string): string {
  const configured = headerSafe(Deno.env.get('EMAIL_FROM') ?? DEFAULT_FROM, 300)
  const match = /<([^>]+)>/.exec(configured)
  const address = match ? match[1] : configured
  const baseName = match ? configured.slice(0, configured.indexOf('<')).trim() : 'Cockpit Kwark'
  const name = headerSafe(fromName ?? baseName, 100).replaceAll('"', '').replaceAll('<', '').replaceAll('>', '')
  return `"${name || 'Cockpit Kwark'}" <${address}>`
}

class ResendProvider implements EmailProvider {
  readonly name = 'resend'

  async send(message: EmailMessage): Promise<EmailResult> {
    // Tolère un copier-coller imparfait du secret : espaces, retour à la ligne ou guillemets autour de la clé.
    const apiKey = Deno.env.get('RESEND_API_KEY')?.trim().replace(/^["']+|["']+$/g, '').trim()
    if (!apiKey) return { ok: false, error: 'RESEND_API_KEY absente des secrets Supabase.' }

    // Délai maximum : un fournisseur qui ne répond pas ne doit jamais bloquer l'application.
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 10_000)
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: buildFrom(message.fromName),
          to: [message.to],
          subject: headerSafe(message.subject, 250),
          text: message.text,
          html: message.html,
          ...(message.replyTo ? { reply_to: headerSafe(message.replyTo, 254) } : {}),
        }),
        signal: controller.signal,
      })
      const raw = await res.text()
      let body: { id?: string; message?: string; name?: string } = {}
      try {
        body = JSON.parse(raw)
      } catch {
        /* réponse non JSON : on garde le texte brut ci-dessous */
      }
      if (!res.ok) return { ok: false, error: `Resend ${res.status} : ${body.message ?? (raw.slice(0, 300) || 'réponse vide')}` }
      return { ok: true, id: body.id }
    } catch (e) {
      const timedOut = e instanceof DOMException && e.name === 'AbortError'
      return { ok: false, error: timedOut ? 'Délai dépassé (10 s) : Resend n’a pas répondu.' : `Resend injoignable : ${(e as Error).message}` }
    } finally {
      clearTimeout(timer)
    }
  }
}

// Gabarit pour le futur service d'e-mail de Kwark : même interface, autre transport.
// class KwarkMailProvider implements EmailProvider {
//   readonly name = 'kwark'
//   async send(message: EmailMessage): Promise<EmailResult> { /* appeler l'API ou le SMTP de Kwark */ }
// }

export function getEmailProvider(): EmailProvider {
  switch ((Deno.env.get('EMAIL_PROVIDER') ?? 'resend').toLowerCase()) {
    // case 'kwark': return new KwarkMailProvider()
    default:
      return new ResendProvider()
  }
}

// ---------------------------------------------------------------------------
// Modèles de messages (français, vouvoiement). Tout texte venant d'un utilisateur est échappé.
// ---------------------------------------------------------------------------
export function escapeHtml(s: string): string {
  return s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

export interface Template {
  /** Paragraphes de texte brut (les retours à la ligne simples sont conservés). */
  paragraphs: string[]
  /** Lien d'action facultatif (bouton dans la version HTML, URL dans la version texte). */
  action?: { label: string; url: string }
  /** Petite mention en bas du message. */
  footer?: string
}

export function renderEmail(t: Template): { text: string; html: string } {
  const text = [
    ...t.paragraphs,
    ...(t.action ? [`${t.action.label} : ${t.action.url}`] : []),
    ...(t.footer ? ['—', t.footer] : []),
  ].join('\n\n')

  const body = t.paragraphs
    .map((p) => `<p style="margin:0 0 16px;line-height:1.55">${escapeHtml(p).replaceAll('\n', '<br>')}</p>`)
    .join('')
  const button = t.action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(t.action.url)}" style="background:#3d57d9;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:12px;display:inline-block">${escapeHtml(t.action.label)}</a></p>`
    : ''
  const footer = t.footer ? `<p style="margin:24px 0 0;font-size:12px;color:#4a5468;line-height:1.5">${escapeHtml(t.footer)}</p>` : ''
  const html =
    `<!doctype html><html lang="fr"><body style="margin:0;background:#f7f9fc;font-family:Inter,Arial,sans-serif;color:#101a33">` +
    `<div style="max-width:560px;margin:0 auto;padding:24px">` +
    `<div style="background:#000e2b;color:#ffffff;padding:16px 24px;border-radius:16px 16px 0 0;font-weight:700;font-size:18px">Cockpit Kwark</div>` +
    `<div style="background:#ffffff;padding:24px;border:1px solid #e1e7f1;border-top:0;border-radius:0 0 16px 16px">${body}${button}${footer}</div>` +
    `</div></body></html>`
  return { text, html }
}
