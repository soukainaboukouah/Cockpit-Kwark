import { Pencil, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Alert, Avatar, Button, ConfirmModal, Loader, Textarea } from '../ui'
import { useAuth } from '../../auth/AuthProvider'
import { frenchError } from '../../lib/errors'
import { formatDateTime } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { COMMENT_COLUMNS } from '../../lib/tickets'
import type { TicketComment } from '../../types'

/** Fil de commentaires d'un ticket : lecture, réponse, modification et suppression de ses propres messages. */
export function CommentThread({ ticketId }: { ticketId: string }) {
  const { profile } = useAuth()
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

  const send = async (e?: FormEvent) => {
    e?.preventDefault()
    if (!profile || sending) return
    if (!draft.trim()) return setSendError('Écrivez un message avant d’envoyer.')
    setSending(true)
    setSendError(null)
    const { data, error: insertError } = await supabase
      .from('ticket_comments')
      .insert({ ticket_id: ticketId, author_id: profile.id, body: draft.trim() })
      .select(COMMENT_COLUMNS)
      .single()
    setSending(false)
    if (insertError) return setSendError(frenchError(insertError, 'Le commentaire n’a pas pu être envoyé. Réessayez.'))
    setComments((prev) => [...prev, data as unknown as TicketComment])
    setDraft('')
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

  return (
    <section aria-labelledby="comments-title" className="space-y-4">
      <h2 id="comments-title" className="text-lg">
        Commentaires {comments.length > 0 && <span className="text-muted">({comments.length})</span>}
      </h2>

      {loading && <Loader label="Chargement des commentaires…" />}
      {error && <Alert tone="error">{error}</Alert>}
      {!loading && !error && comments.length === 0 && (
        <p className="rounded-button border border-dashed border-divider px-4 py-6 text-center text-sm text-muted">
          Aucun commentaire pour l’instant. Écrivez le premier message ci-dessous.
        </p>
      )}

      <ul className="space-y-3">
        {comments.map((c) => {
          const mine = c.author_id === profile?.id
          const name = c.author_name || 'Utilisateur supprimé'
          const edited = c.updated_at !== c.created_at
          return (
            <li key={c.id} className="flex gap-3 rounded-card border border-line bg-white p-4">
              <Avatar name={name} size={32} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold text-navy">{name}</span>
                  <time dateTime={c.created_at} className="text-xs text-muted">
                    {formatDateTime(c.created_at)}
                  </time>
                  {edited && <span className="text-xs text-muted">(modifié)</span>}
                  {mine && editingId !== c.id && (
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
              </div>
            </li>
          )
        })}
      </ul>

      <form onSubmit={send} className="space-y-3" noValidate>
        <Textarea
          label="Votre réponse"
          rows={3}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKey}
          error={sendError ?? undefined}
          hint="Ctrl ou Cmd + Entrée pour envoyer."
        />
        <Button type="submit" loading={sending}>
          Envoyer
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
