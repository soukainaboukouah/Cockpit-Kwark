import { AtSign, Lock, Mail, Paperclip, Pencil, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { DateText, Alert, Avatar, Badge, Button, ConfirmModal, Loader, cx, useToast } from '../ui'
import { useAuth } from '../../auth/AuthProvider'
import { ACCEPT, attachFiles, discardFiles, fileProblem, formatSize, uploadFile, type UploadedFile } from '../../lib/attachments'
import { notifyMentions, sendReplyToRequester } from '../../lib/email'
import { frenchError } from '../../lib/errors'
import { mentionedIds, splitMentions, type Mentionable } from '../../lib/mentions'
import { supabase } from '../../lib/supabase'
import { COMMENT_COLUMNS } from '../../lib/tickets'
import type { TicketAttachment, TicketComment } from '../../types'
import { InlineAttachments } from './AttachmentsSection'
import { MentionTextarea } from './MentionTextarea'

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
 *  - « Réponse au demandeur » : envoyée par e-mail depuis KBoard, et affichée dans le fil.
 * Le mode par défaut est la note interne : on n'envoie jamais un e-mail par accident.
 * Si le demandeur a un compte mais que la réponse par e-mail n'est pas possible (retour « Signaler »), le second choix est
 * un message visible dans « Mes demandes ». Sans demandeur, l'équipe n'écrit que des notes internes.
 *
 * « @ » mentionne une personne de l'équipe, dans les notes internes seulement : elles seules restent invisibles du demandeur.
 */
export function CommentThread({
  ticketId,
  ticketNumber,
  canEmailRequester,
  isTeam,
  requesterHasAccount,
  canAttach,
  attachments,
  onAttachmentsChanged,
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
  /** Personne de l'équipe (membre du projet ou super admin) : notes internes et mentions. */
  isTeam: boolean
  /** Le demandeur a un compte : il lit les messages publics dans « Mes demandes ». */
  requesterHasAccount: boolean
  canAttach: boolean
  /** Toutes les pièces du ticket : chacune s'affiche sous son commentaire. */
  attachments: TicketAttachment[]
  onAttachmentsChanged: () => Promise<void> | void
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
  const [people, setPeople] = useState<Mentionable[]>([])
  const [files, setFiles] = useState<File[]>([])
  const fileInput = useRef<HTMLInputElement>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const { hash } = useLocation()
  const target = hash.startsWith('#commentaire-') ? hash.slice('#commentaire-'.length) : null

  // Deux destinataires possibles ? Sinon, l'équipe écrit une note interne, et un collaborateur un message public.
  const hasChoice = isTeam && (canEmailRequester || requesterHasAccount)
  const byEmail = canEmailRequester && mode === 'demandeur'
  const internal = isTeam && !(hasChoice && mode === 'demandeur')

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
    if (!isTeam) return
    let alive = true
    // Sans la liste, on peut toujours écrire : seules les propositions après « @ » manquent.
    void supabase.rpc('mentionable_people', { p_ticket_id: ticketId }).then(({ data }) => alive && setPeople((data ?? []) as Mentionable[]))
    return () => {
      alive = false
    }
  }, [ticketId, isTeam])

  // Arrivée depuis une notification ou un e-mail : on va droit au commentaire concerné.
  useEffect(() => {
    if (!target || loading) return
    document.getElementById(`commentaire-${target}`)?.scrollIntoView({ block: 'center' })
  }, [target, loading])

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
    if (next === 'demandeur' && canEmailRequester && draft.trim() === '') {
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

    if (byEmail) {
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

    // Les fichiers partent d'abord : si l'un d'eux échoue, rien n'est publié et le texte reste dans le champ.
    const uploaded: UploadedFile[] = []
    try {
      for (const file of files) uploaded.push(await uploadFile(ticketId, file))
    } catch (err) {
      void discardFiles(uploaded.map((f) => f.path))
      setSending(false)
      return setSendError(err instanceof Error ? err.message : 'Un fichier n’a pas pu être envoyé. Réessayez.')
    }
    const { data, error: insertError } = await supabase
      .from('ticket_comments')
      .insert({ ticket_id: ticketId, author_id: profile.id, body: draft.trim(), visibility: internal ? 'interne' : 'public' })
      .select(COMMENT_COLUMNS)
      .single()
    if (insertError) {
      void discardFiles(uploaded.map((f) => f.path))
      setSending(false)
      return setSendError(frenchError(insertError, 'Le commentaire n’a pas pu être envoyé. Réessayez.'))
    }
    let comment = data as unknown as TicketComment
    if (internal) comment = await syncMentions(comment)
    setComments((prev) => [...prev, comment])
    setDraft('')
    setPrefill('')
    setFiles([])
    setSending(false)
    if (uploaded.length > 0) {
      try {
        await attachFiles(ticketId, profile.id, uploaded, comment.id)
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Les pièces jointes n’ont pas pu être ajoutées.')
      }
      await onAttachmentsChanged()
    }
  }

  /** Aligne les mentions enregistrées sur le texte de la note, et prévient les nouvelles personnes. */
  const syncMentions = async (c: TicketComment): Promise<TicketComment> => {
    const before = c.mentions ?? []
    // Une personne déjà mentionnée qui a changé de nom depuis reste reconnue par le nom écrit dans la note.
    const known = [...people, ...before.map((m) => ({ id: m.user_id, name: m.label, role: '' }))]
    const wanted = [...new Set(mentionedIds(c.body, known))]
    const added = wanted.filter((id) => !before.some((m) => m.user_id === id))
    const removed = before.filter((m) => !wanted.includes(m.user_id))
    if (added.length === 0 && removed.length === 0) return c
    let mentions = before.filter((m) => !removed.includes(m))
    if (removed.length > 0) await supabase.from('comment_mentions').delete().eq('comment_id', c.id).in('user_id', removed.map((m) => m.user_id))
    if (added.length > 0) {
      const { data, error: mentionError } = await supabase.from('comment_mentions').insert(added.map((id) => ({ comment_id: c.id, user_id: id }))).select('user_id, label')
      if (mentionError) toast.error(frenchError(mentionError, 'La note est enregistrée, mais les personnes mentionnées n’ont pas pu être prévenues.'))
      else {
        mentions = [...mentions, ...(data as { user_id: string; label: string }[])]
        void notifyMentions(ticketId, c.id)
      }
    }
    return { ...c, mentions }
  }

  const addFiles = (list: File[]) => {
    const problems = list.map(fileProblem).filter((p): p is string => !!p)
    setSendError(problems.length > 0 ? problems.join(' ') : null)
    setFiles((prev) => [...prev, ...list.filter((f) => !fileProblem(f))].slice(0, 10))
  }

  const insertAt = () => {
    const el = area.current
    if (!el) return
    el.focus()
    const at = el.selectionStart
    const text = `${/[^\s(]$/.test(draft.slice(0, at)) ? ' ' : ''}@`
    // `insertText` garde l'annulation du navigateur et déclenche la saisie normale : la liste s'ouvre.
    document.execCommand('insertText', false, text)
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
    const updated = data as unknown as TicketComment
    const synced = updated.visibility === 'interne' && isTeam ? await syncMentions(updated) : updated
    setComments((prev) => prev.map((x) => (x.id === c.id ? synced : x)))
    setEditingId(null)
  }

  const remove = async (c: TicketComment) => {
    const { data, error: deleteError } = await supabase.from('ticket_comments').delete().eq('id', c.id).select('id')
    if (deleteError) throw new Error(frenchError(deleteError, 'Le commentaire n’a pas pu être supprimé.'))
    if (!data || data.length === 0) throw new Error('Vous ne pouvez supprimer que vos propres commentaires.')
    setComments((prev) => prev.filter((x) => x.id !== c.id))
    // Ses pièces jointes ont disparu avec lui : on efface aussi les fichiers.
    const mine = attachments.filter((a) => a.comment_id === c.id)
    if (mine.length > 0) {
      await discardFiles(mine.flatMap((a) => (a.storage_path ? [a.storage_path] : [])))
      await onAttachmentsChanged()
    }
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
            <li
              key={c.id}
              id={`commentaire-${c.id}`}
              className={cx('flex scroll-mt-24 gap-3 rounded-card border bg-surface p-4', c.visibility === 'interne' ? 'border-dashed border-field' : 'border-line', c.id === target && 'ring-2 ring-periwinkle-pressed')}
            >
              <Avatar name={name} size={32} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold text-heading">{name}</span>
                  <DateText value={c.created_at} className="text-xs text-muted" />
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
                    <MentionTextarea label="Modifier le commentaire" hideLabel rows={3} value={editText} onChange={setEditText} people={c.visibility === 'interne' ? people : []} error={editError ?? undefined} />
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
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm">
                    {splitMentions(c.body, (c.mentions ?? []).map((m) => m.label)).map((part, i) =>
                      part.name ? (
                        <span key={i} data-mention="" className="rounded-md bg-periwinkle-soft px-1 font-semibold text-periwinkle-pressed">
                          {part.text}
                        </span>
                      ) : (
                        part.text
                      ),
                    )}
                  </p>
                )}
                <InlineAttachments items={attachments.filter((a) => a.comment_id === c.id)} />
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
        {hasChoice && (
          <fieldset className="min-w-0">
            <legend className="text-sm font-semibold text-heading">Type de message</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {(
                [
                  { value: 'interne', title: 'Note interne', hint: 'Visible de l’équipe seulement.' },
                  canEmailRequester
                    ? { value: 'demandeur' as const, title: 'Réponse au demandeur (e-mail)', hint: `Envoyée par e-mail à ${requesterEmail}.` }
                    : { value: 'demandeur' as const, title: 'Message au demandeur', hint: 'Visible dans « Mes demandes », sans e-mail.' },
                ] as const
              ).map((o) => (
                <label
                  key={o.value}
                  className={`flex min-h-11 cursor-pointer items-start gap-2 rounded-button border bg-surface px-3 py-2 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-periwinkle-pressed ${
                    mode === o.value ? 'border-periwinkle-pressed bg-periwinkle-soft' : 'border-field'
                  }`}
                >
                  <input type="radio" name="comment-mode" value={o.value} checked={mode === o.value} onChange={() => chooseMode(o.value)} className="mt-1 accent-[var(--color-action)]" />
                  <span className="min-w-0">
                    <span className="block font-semibold text-heading">{o.title}</span>
                    <span className="block text-xs text-muted [overflow-wrap:anywhere]">{o.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <MentionTextarea
          areaRef={area}
          id={COMPOSER_ID}
          label={byEmail ? 'Réponse au demandeur' : internal ? 'Note interne' : hasChoice ? 'Message au demandeur' : 'Votre réponse'}
          rows={byEmail ? 8 : 3}
          value={draft}
          onChange={setDraft}
          onSubmit={() => void send()}
          onPaste={(e) => {
            const pasted = Array.from(e.clipboardData.files)
            if (pasted.length === 0 || byEmail || !canAttach) return
            e.preventDefault()
            addFiles(pasted)
          }}
          people={internal ? people : []}
          error={sendError ?? undefined}
          hint={
            byEmail
              ? `${prefill && prefill === aiDraft ? 'Brouillon de l’IA : relisez-le avant d’envoyer. ' : ''}Votre signature est ajoutée automatiquement. Les pièces jointes ne partent pas par e-mail. Ctrl ou Cmd + Entrée pour envoyer.`
              : internal
                ? 'Visible de l’équipe seulement. Tapez @ pour mentionner une personne : elle reçoit une notification. Ctrl ou Cmd + Entrée pour envoyer.'
                : 'Ctrl ou Cmd + Entrée pour envoyer.'
          }
        />
        {files.length > 0 && !byEmail && (
          <ul aria-label="Fichiers à joindre" className="flex flex-wrap gap-2">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-field border border-line bg-surface pl-2.5 text-xs">
                <Paperclip className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                <span className="truncate">{f.name}</span>
                <span className="shrink-0 text-muted">{formatSize(f.size)}</span>
                <button type="button" disabled={sending} onClick={() => setFiles((prev) => prev.filter((_, k) => k !== i))} aria-label={`Retirer ${f.name}`} className="inline-flex size-8 shrink-0 items-center justify-center rounded-field text-muted hover:text-ink">
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {canAttach && !byEmail && (
            <>
              <Button variant="secondary" disabled={sending} aria-label="Joindre un fichier au message" title="Joindre un fichier" onClick={() => fileInput.current?.click()}>
                <Paperclip className="h-4 w-4" aria-hidden="true" />
              </Button>
              <input
                ref={fileInput}
                type="file"
                multiple
                accept={ACCEPT}
                className="hidden"
                aria-label="Choisir des fichiers à joindre au message"
                onChange={(e) => {
                  addFiles(Array.from(e.target.files ?? []))
                  e.target.value = ''
                }}
              />
            </>
          )}
          {internal && people.length > 0 && (
            <Button variant="secondary" aria-label="Mentionner une personne" title="Mentionner une personne" onClick={insertAt}>
              <AtSign className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
          <Button type="submit" loading={sending} className="ml-auto">
            {byEmail ? (
              <>
                <Mail className="h-4 w-4" aria-hidden="true" />
                Envoyer par e-mail
              </>
            ) : internal ? (
              'Ajouter la note'
            ) : (
              'Envoyer'
            )}
          </Button>
        </div>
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
