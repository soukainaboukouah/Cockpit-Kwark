import { FileSpreadsheet, FileText, Link2, Lock, Plus, Trash2, UploadCloud } from 'lucide-react'
import { useId, useRef, useState, type DragEvent, type FormEvent } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { ACCEPT, ATTACHMENT_HINT, attachFiles, attachLink, deleteAttachment, fileFamily, fileProblem, formatSize, hostOf, uploadFile, type UploadedFile } from '../../lib/attachments'
import type { TicketAttachment } from '../../types'
import { Alert, Button, Card, ConfirmModal, Input, Modal, SkeletonRows, Spinner, cx, useToast } from '../ui'

const TILE: Record<ReturnType<typeof fileFamily>, { label: string; short: string; className: string }> = {
  image: { label: 'Image', short: 'IMG', className: 'bg-periwinkle-soft text-periwinkle-pressed' },
  pdf: { label: 'PDF', short: 'PDF', className: 'bg-danger-soft text-danger-ink' },
  word: { label: 'Word', short: 'DOC', className: 'bg-periwinkle-soft text-periwinkle-pressed' },
  excel: { label: 'Excel', short: 'XLS', className: 'bg-success-soft text-success-ink' },
  lien: { label: 'Lien', short: '', className: 'bg-neutral-soft text-heading' },
}

const describe = (a: TicketAttachment) => {
  const family = TILE[fileFamily(a)].label
  return a.kind === 'lien' ? `${family} · ${hostOf(a.url ?? '')}` : `${family}${a.size_bytes ? ` · ${formatSize(a.size_bytes)}` : ''}`
}

/** Bloc « Pièces jointes » de la fiche ticket : miniatures, ajout de fichiers (bouton ou glisser-déposer) et de liens. */
export function AttachmentsSection({
  ticketId,
  items,
  loading,
  error,
  canAdd,
  visibleToRequester,
  onChanged,
}: {
  ticketId: string
  items: TicketAttachment[]
  loading: boolean
  error: string | null
  canAdd: boolean
  /** Rappel affiché à l'équipe : le demandeur a un compte et voit les pièces jointes au ticket. */
  visibleToRequester: boolean
  onChanged: () => Promise<void> | void
}) {
  const { profile } = useAuth()
  const toast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const headingId = useId()
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [problems, setProblems] = useState<string[]>([])
  const [linking, setLinking] = useState(false)
  const [deleting, setDeleting] = useState<TicketAttachment | null>(null)

  const add = async (files: File[]) => {
    if (!profile || busy || files.length === 0) return
    const errors: string[] = []
    const done: UploadedFile[] = []
    for (const [i, file] of files.entries()) {
      const problem = fileProblem(file)
      if (problem) {
        errors.push(problem)
        continue
      }
      setBusy(files.length > 1 ? `Envoi du fichier ${i + 1} sur ${files.length}…` : 'Envoi du fichier…')
      try {
        done.push(await uploadFile(ticketId, file))
      } catch (e) {
        errors.push(e instanceof Error ? e.message : 'Un fichier n’a pas pu être envoyé.')
      }
    }
    try {
      await attachFiles(ticketId, profile.id, done)
      if (done.length > 0) toast.success(done.length > 1 ? `${done.length} pièces jointes ajoutées.` : `« ${done[0].name} » ajouté.`)
    } catch (e) {
      errors.push(e instanceof Error ? e.message : 'Les pièces jointes n’ont pas pu être ajoutées.')
    }
    setProblems(errors)
    setBusy(null)
    await onChanged()
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    void add(Array.from(e.dataTransfer.files))
  }

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={headingId} className="text-lg">
          Pièces jointes{items.length > 0 && ` · ${items.length}`}
        </h2>
        {canAdd && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={!!busy} onClick={() => input.current?.click()}>
              <Plus className="size-4" aria-hidden="true" />
              Ajouter un fichier
            </Button>
            <Button variant="secondary" disabled={!!busy} onClick={() => setLinking(true)}>
              <Plus className="size-4" aria-hidden="true" />
              Ajouter un lien
            </Button>
            <input
              ref={input}
              type="file"
              multiple
              accept={ACCEPT}
              className="hidden"
              aria-label="Choisir des fichiers à joindre au ticket"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? [])
                e.target.value = ''
                void add(files)
              }}
            />
          </div>
        )}
      </div>

      {error && <Alert tone="error" className="mt-3">{error}</Alert>}
      {problems.length > 0 && (
        <Alert tone="error" className="mt-3">
          {problems.map((p) => (
            <p key={p} className="[overflow-wrap:anywhere]">{p}</p>
          ))}
        </Alert>
      )}
      {loading && <div className="mt-3"><SkeletonRows rows={1} label="Chargement des pièces jointes…" /></div>}
      {!loading && !error && items.length === 0 && <p className="mt-2 text-sm text-muted">Aucune pièce jointe.</p>}
      {items.length > 0 && (
        <ul aria-labelledby={headingId} className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {items.map((a) => {
            const tile = TILE[fileFamily(a)]
            const canDelete = a.author_id === profile?.id || profile?.role === 'super_admin'
            return (
              <li key={a.id} className="relative min-w-0 overflow-hidden rounded-button border border-line bg-surface hover:border-field">
                <a href={a.href ?? undefined} target="_blank" rel="noopener noreferrer" className="block" title={`${a.name} · ajouté par ${a.author_name || 'un utilisateur supprimé'}`}>
                  <span aria-hidden="true" className={cx('flex h-20 items-center justify-center text-lg font-bold', tile.className)}>
                    {a.preview ? <img src={a.preview} alt="" loading="lazy" className="size-full object-cover" /> : a.kind === 'lien' ? <Link2 className="size-6" /> : tile.short}
                  </span>
                  <span className="block px-3 py-2">
                    <span className="block truncate text-sm font-semibold text-heading">{a.name}</span>
                    <span className="block truncate text-xs text-muted">{describe(a)}</span>
                    {a.comment_id && (
                      <span className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                        {a.comment?.visibility === 'interne' && <Lock className="size-3 shrink-0" aria-hidden="true" />}
                        <span className="truncate">{a.comment?.visibility === 'interne' ? 'Dans une note interne' : 'Dans un commentaire'}</span>
                      </span>
                    )}
                  </span>
                  <span className="sr-only"> (s’ouvre dans un nouvel onglet)</span>
                </a>
                {canDelete && (
                  <button
                    type="button"
                    aria-label={`Supprimer la pièce jointe ${a.name}`}
                    onClick={() => setDeleting(a)}
                    className="absolute top-1.5 right-1.5 inline-flex size-8 items-center justify-center rounded-field border border-line bg-surface text-muted hover:text-danger-ink"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {canAdd && (
        <div
          data-zone-depot=""
          onDragOver={(e) => {
            e.preventDefault()
            setOver(true)
          }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
          className={cx('mt-3 flex min-h-14 items-center justify-center gap-2 rounded-button border border-dashed px-4 py-3 text-center text-sm text-muted', over ? 'border-periwinkle-pressed bg-periwinkle-soft text-ink' : 'border-field')}
        >
          {busy ? <Spinner className="size-4 shrink-0" /> : <UploadCloud className="size-4 shrink-0" aria-hidden="true" />}
          <span role="status">{busy ?? `Glissez un fichier ici · ${ATTACHMENT_HINT}`}</span>
        </div>
      )}
      {canAdd && visibleToRequester && <p className="mt-2 text-xs text-muted">Le demandeur voit ces pièces jointes. Pour un document réservé à l’équipe, joignez-le à une note interne.</p>}

      {linking && <LinkModal ticketId={ticketId} onClose={() => setLinking(false)} onAdded={onChanged} />}
      <ConfirmModal
        open={!!deleting}
        title="Supprimer cette pièce jointe ?"
        confirmLabel="Supprimer"
        danger
        onConfirm={async () => {
          await deleteAttachment(deleting!)
          toast.success('Pièce jointe supprimée.')
          await onChanged()
        }}
        onClose={() => setDeleting(null)}
      >
        <p className="[overflow-wrap:anywhere]">« {deleting?.name} » sera supprimé définitivement.</p>
      </ConfirmModal>
    </Card>
  )
}

function LinkModal({ ticketId, onClose, onAdded }: { ticketId: string; onClose: () => void; onAdded: () => Promise<void> | void }) {
  const { profile } = useAuth()
  const toast = useToast()
  const [url, setUrl] = useState('')
  const [name, setName] = useState('')
  const [urlError, setUrlError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!profile) return
    let clean = url.trim()
    if (clean && !/^[a-z][a-z0-9+.-]*:/i.test(clean)) clean = `https://${clean}`
    let valid = false
    try {
      const u = new URL(clean)
      valid = /^https?:$/.test(u.protocol) && u.hostname.includes('.')
      clean = u.href
    } catch {
      /* adresse illisible */
    }
    if (!valid || clean.length > 2000) return setUrlError('Saisissez une adresse web complète, par exemple https://exemple.fr/page.')
    setUrlError(null)
    setSaving(true)
    setError(null)
    try {
      await attachLink(ticketId, profile.id, clean, name.trim() || hostOf(clean))
      toast.success('Lien ajouté.')
      onClose()
      await onAdded()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Le lien n’a pas pu être ajouté. Réessayez.')
      setSaving(false)
    }
  }

  return (
    <Modal open title="Ajouter un lien" onClose={onClose}>
      <form onSubmit={save} noValidate className="space-y-4">
        <Input label="Adresse du lien" type="url" inputMode="url" autoFocus autoComplete="off" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} error={urlError} />
        <Input label="Nom affiché (facultatif)" autoComplete="off" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} hint="Sans nom, le site est affiché." />
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={onClose} disabled={saving}>Annuler</Button>
          <Button type="submit" loading={saving}>Ajouter le lien</Button>
        </div>
      </form>
    </Modal>
  )
}

/** Pièces d'un commentaire, en ligne sous son texte. */
export function InlineAttachments({ items }: { items: TicketAttachment[] }) {
  if (items.length === 0) return null
  return (
    <ul aria-label="Pièces jointes du commentaire" className="mt-2 flex flex-wrap gap-2">
      {items.map((a) => (
        <li key={a.id} className="max-w-full min-w-0">
          <a href={a.href ?? undefined} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-field border border-line bg-page px-2.5 text-xs font-medium text-periwinkle-pressed hover:underline">
            {fileFamily(a) === 'excel' ? <FileSpreadsheet className="size-3.5 shrink-0" aria-hidden="true" /> : <FileText className="size-3.5 shrink-0" aria-hidden="true" />}
            <span className="truncate">{a.name}</span>
            {a.size_bytes && <span className="shrink-0 font-normal text-muted">{formatSize(a.size_bytes)}</span>}
            <span className="sr-only"> (s’ouvre dans un nouvel onglet)</span>
          </a>
        </li>
      ))}
    </ul>
  )
}
