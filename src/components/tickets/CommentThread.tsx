import { Lock, Mail, Pencil, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { Alert, Avatar, Badge, Button, ConfirmModal, Loader, Textarea, useToast } from '../ui'
import { useAuth } from '../../auth/AuthProvider'
import { sendReplyToRequester } from '../../lib/email'
import { frenchError } from '../../lib/errors'
import { formatDateTime } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { COMMENT_COLUMNS } from '../../lib/tickets'
import type { TicketComment } from '../../types'

type Mode = 'interne' | 'demandeur'

/** Ligne ajoutée au fil par la fiche (changement d'historique, heures saisies) : sert à l'onglet « Tout ». */
export interface FeedItem {
  id: string
  at: string
  node: ReactNode
}

const COMPOSER_ID = 'ticket-comment-composer'

/**
 * Fil de commentaires d'un ticket : lecture, réponse, modification et suppression de ses propres messages.
 *
 * Sur un ticket helpdesk dont le demandeur a une adresse e-mail, l'équipe choisit entre :
 *  - « Note interne » : visible de l'équipe seulement (jamais du demandeur) ;
 *  - « Réponse au demandeur » : envoyée par e-mail depuis Cockpit, et affichée dans le fil.
 * Le mode par défaut est la note interne : on n'envoie jamais un e-mail par accident.
 */
export function CommentThread({
  ticketId,
  ticketNumber,
  canEmailRequester,
  requesterEmail,
  requesterName,
  aiDraft,
  view = 'comments',
  extra = [],
  replyRequest = 0,
  onCount,
}: {
  ticketId: string
  ticketNumber: number
  canEmailRequester: boolean
  requesterEmail: string | null
  requesterName: string | null
  /** Brouillon de l'IA (proposé ou validé) : sert à pré-remplir la réponse au demandeur. */
  aiDraft: string | null
  /** « all » : commentaires, changements et heures mêlés par date ; « comments » : commentaires seuls. */
  view?: 'all' | 'comments'
  extra?: FeedItem[]
  /** Chaque augmentation ouvre « Réponse au demandeur » et place le curseur dans le champ. */
  replyRequest?: number
  onCount?: (n: number) => void
}) {
  const { profile } = useAuth()
  const toast = useToast()
  const [mode, setMode] = useState<Mode>('interne')
  // Texte inséré automatiquement dans le champ (brouillon de l'IA ou formule d'accueil) : on le retire si on change d'avis.
  const [prefill, setPrefill] = useState('')
  const [comments, setComments] = useState<TicketComment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const [editError, setEditError] = useState<string | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)
  const [deleting, setDeleting] = useState<TicketComment | null>(null)

  const load = useCallback(async () => {
    const { data, error: loadError } = await supabase
      .from('ticket_comments')
      .select(COMMENT_COLUMNS)
      .eq('ticket_id', ticketId)
      .order('created_at', { ascending: true })
    if (loadError) setError(frenchError(loadError, 'Impossible de charger les commentaires.'))
    else {
      setError(null)
      setComments(data as unknown as TicketComment[])
    }
    setLoading(false)
  }, [ticketId])

  useEffect(() => {
    setLoading(true)
    void load()
  }, [load])

  useEffect(() => {
    onCount?.(comments.length)
  }, [comments.length, onCount])

  // Le brouillon de l'IA arrive parfois après l'ouverture du champ : on remplace alors la simple formule d'accueil.
  useEffect(() => {
    if (mode === 'demandeur' && aiDraft && prefill && draft === prefill && prefill !== aiDraft) {
      setDraft(aiDraft)
      setPrefill(aiDraft)
    }
  }, [aiDraft, mode, prefill, draft])

  const chooseMode = (next: Mode) => {
    setMode(next)
    setSendError(null)
    if (next === 'demandeur' && draft.trim() === '') {
      const text = aiDraft ?? `Bonjour${requesterName ? ` ${requesterName}` : ''},\n\nMerci pour votre demande n° ${ticketNumber}.\n\n`
      setDraft(text)
      setPrefill(text)
    } else if (next === 'interne' && prefill && draft === prefill) {
      setDraft('')
      setPrefill('')
    }
  }

  const lastReply = useRef(replyRequest)
  useEffect(() => {
    if (replyRequest === lastReply.current) return
    lastReply.current = replyRequest
    if (canEmailRequester) chooseMode('demandeur')
    window.setTimeout(() => document.getElementById(COMPOSER_ID)?.focus(), 50)
    // chooseMode dépend de l'état courant : on ne relance que sur une nouvelle demande de réponse.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replyRequest])

  const send = async (e?: FormEvent) => {
    e?.preventDefault()
    if (!profile || sending) return
    if (!draft.trim()) return setSendError('Écrivez un message avant d’envoyer.')
    setSending(true)
    setSendError(null)

    if (canEmailRequester && mode === 'demandeur') {
      try {
        const result = await sendReplyToRequester(ticketId, draft.trim())
        setComments((prev) => [...prev, result.comment])
        setDraft('')
        setPrefill('')
        if (result.emailStatus === 'envoye') toast.success(`Réponse envoyée à ${requesterEmail}.`)
        else toast.error(result.message ?? 'La réponse est enregistrée, mais l’e-mail n’a pas pu partir.')
      } catch (err) {
        setSendError(err instanceof Error ? err.message : 'La réponse n’a pas pu être envoyée. Réessayez.')
      }
      setSending(false)
      return
    }

    const { data, error: insertError } = await supabase
      .from('ticket_comments')
      // Avec le choix « note / réponse », le mode « interne » est une vraie note d'équipe ; sinon le commentaire reste public (comportement habituel).
      .insert({ ticket_id: ticketId, author_id: profile.id, body: draft.trim(), visibility: canEmailRequester ? 'interne' : 'public' })
      .select(COMMENT_COLUMNS)
      .single()
    setSending(false)
    if (insertError) return setSendError(frenchError(insertError, 'Le commentaire n’a pas pu être envoyé. Réessayez.'))
    setComments((prev) => [...prev, data as unknown as TicketComment])
    setDraft('')
    setPrefill('')
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void send()
  }

  const saveEdit = async (c: TicketComment) => {
    if (!editText.trim()) return setEditError('Le commentaire ne peut pas être vide.')
    setSavingEdit(true)
    setEditError(null)
    const { data, error: updateError } = await supabase
      .from('ticket_comments')
      .update({ body: editText.trim() })
      .eq('id', c.id)
      .select(COMMENT_COLUMNS)
      .single()
    setSavingEdit(false)
    if (updateError) return setEditError(frenchError(updateError, 'La modification n’a pas pu être enregistrée.'))
    setComments((prev) => prev.map((x) => (x.id === c.id ? (data as unknown as TicketComment) : x)))
    setEditingId(null)
  }

  const remove = async (c: TicketComment) => {
    const { data, error: deleteError } = await supabase.from('ticket_comments').delete().eq('id', c.id).select('id')
    if (deleteError) throw new Error(frenchError(deleteError, 'Le commentaire n’a pas pu être supprimé.'))
    if (!data || data.length === 0) throw new Error('Vous ne pouvez supprimer que vos propres commentaires.')
    setComments((prev) => prev.filter((x) => x.id !== c.id))
  }

  const feed = useMemo(() => {
    const items: ({ kind: 'c'; at: string; c: TicketComment } | { kind: 'x'; at: string; x: FeedItem })[] = comments.map((c) => ({ kind: 'c', at: c.created_at, c }))
    if (view === 'all') for (const x of extra) items.push({ kind: 'x', at: x.at, x })
    return items.sort((a, b) => a.at.localeCompare(b.at))
  }, [comments, extra, view])

  return (
    <section aria-labelledby="comments-title" className="space-y-4">
      <h2 id="comments-title" className="text-lg">
        {view === 'all' ? 'Activité' : 'Commentaires'} {comments.length > 0 && <span className="text-muted">({comments.length})</span>}
      </h2>

      {loading && <Loader label="Chargement des commentaires…" />}
      {error && <Alert tone="error">{error}</Alert>}
      {!loading && !error && comments.length === 0 && (
        <p className="rounded-button border border-dashed border-divider px-4 py-6 text-center text-sm text-muted">
          Aucun commentaire pour l’instant. Écrivez le premier message ci-dessous.
        </p>
      )}

      <ul className="space-y-3">
        {feed.map((item) => {
          if (item.kind === 'x') {
            return (
              <li key={`x-${item.x.id}`} className="rounded-button bg-neutral-soft px-4 py-2 text-sm">
                {item.x.node}
              </li>
            )
          }
          const c = item.c
          const mine = c.author_id === profile?.id
          const name = c.author_name || 'Utilisateur supprimé'
          const edited = c.updated_at !== c.created_at
          return (
            <li key={c.id} className={`flex gap-3 rounded-card border bg-white p-4 ${c.visibility === 'interne' ? 'border-dashed border-field' : 'border-line'}`}>
              <Avatar name={name} size={32} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold text-navy">{name}</span>
                  <time dateTime={c.created_at} className="text-xs text-muted">
                    {formatDateTime(c.created_at)}
                  </time>
                  {edited && <span className="text-xs text-muted">(modifié)</span>}
                  {c.visibility === 'interne' && (
                    <Badge tone="neutral">
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      Note interne
                    </Badge>
                  )}
                  {c.email_status === 'envoye' && (
                    <Badge tone="success">
                      <Mail className="h-3 w-3" aria-hidden="true" />
                      Envoyé par e-mail
                      <span className="sr-only"> à {c.emailed_to}</span>
                    </Badge>
                  )}
                  {c.email_status === 'echec' && (
                    <Badge tone="warning">
                      <Mail className="h-3 w-3" aria-hidden="true" />
                      E-mail non envoyé
                    </Badge>
                  )}
                  {mine && editingId !== c.id && !c.email_status && (
                    <span className="ml-auto flex gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label="Modifier mon commentaire"
                        onClick={() => {
                          setEditingId(c.id)
                          setEditText(c.body)
                          setEditError(null)
                        }}
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </Button>
                      <Button variant="ghost" size="sm" aria-label="Supprimer mon commentaire" onClick={() => setDeleting(c)}>
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </span>
                  )}
                </div>
                {editingId === c.id ? (
                  <div className="mt-2 space-y-2">
                    <Textarea label="Modifier le commentaire" hideLabel rows={3} value={editText} onChange={(e) => setEditText(e.target.value)} error={editError ?? undefined} />
                    <div className="flex gap-2">
                      <Button size="sm" loading={savingEdit} onClick={() => void saveEdit(c)}>
                        Enregistrer
                      </Button>
                      <Button size="sm" variant="secondary" disabled={savingEdit} onClick={() => setEditingId(null)}>
                        Annuler
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm">{c.body}</p>
                )}
                {c.email_status === 'echec' && (
                  <p className="mt-2 text-xs text-muted">
                    La réponse est enregistrée, mais l’e-mail n’est pas parti : contactez le demandeur autrement. Le détail est dans le journal des e-mails.
                  </p>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      <form onSubmit={send} className="space-y-3" noValidate>
        {canEmailRequester && (
          <fieldset className="min-w-0">
            <legend className="text-sm font-semibold text-navy">Type de message</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {(
                [
                  { value: 'interne', title: 'Note interne', hint: 'Visible de l’équipe seulement.' },
                  { value: 'demandeur', title: 'Réponse au demandeur (e-mail)', hint: `Envoyée par e-mail à ${requesterEmail}.` },
                ] as const
              ).map((o) => (
                <label
                  key={o.value}
                  className={`flex min-h-11 cursor-pointer items-start gap-2 rounded-button border bg-white px-3 py-2 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-periwinkle-pressed ${
                    mode === o.value ? 'border-periwinkle-pressed bg-periwinkle-soft' : 'border-field'
                  }`}
                >
                  <input type="radio" name="comment-mode" value={o.value} checked={mode === o.value} onChange={() => chooseMode(o.value)} className="mt-1 accent-[var(--color-action)]" />
                  <span className="min-w-0">
                    <span className="block font-semibold text-navy">{o.title}</span>
                    <span className="block text-xs text-muted [overflow-wrap:anywhere]">{o.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <Textarea
          id={COMPOSER_ID}
          label={canEmailRequester ? (mode === 'demandeur' ? 'Réponse au demandeur' : 'Note interne') : 'Votre réponse'}
          rows={mode === 'demandeur' ? 8 : 3}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKey}
          error={sendError ?? undefined}
          hint={
            canEmailRequester && mode === 'demandeur'
              ? `${prefill && prefill === aiDraft ? 'Brouillon de l’IA : relisez-le avant d’envoyer. ' : ''}Votre signature est ajoutée automatiquement. Ctrl ou Cmd + Entrée pour envoyer.`
              : 'Ctrl ou Cmd + Entrée pour envoyer.'
          }
        />
        <Button type="submit" loading={sending}>
          {canEmailRequester && mode === 'demandeur' ? (
            <>
              <Mail className="h-4 w-4" aria-hidden="true" />
              Envoyer par e-mail
            </>
          ) : canEmailRequester ? (
            'Ajouter la note'
          ) : (
            'Envoyer'
          )}
        </Button>
      </form>

      <ConfirmModal
        open={!!deleting}
        title="Supprimer ce commentaire ?"
        confirmLabel="Supprimer"
        danger
        onConfirm={() => remove(deleting!)}
        onClose={() => setDeleting(null)}
      >
        Cette action est définitive.
      </ConfirmModal>
    </section>
  )
}
