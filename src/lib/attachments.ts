import { useCallback, useEffect, useRef, useState } from 'react'
import { frenchError } from './errors'
import { supabase } from './supabase'
import type { TicketAttachment } from '../types'
import { useRealtimeRefresh } from './useRealtimeRefresh'

const BUCKET = 'ticket-attachments'
const COLUMNS = 'id, ticket_id, comment_id, kind, name, storage_path, url, mime_type, size_bytes, author_id, author_name, created_at, comment:ticket_comments(visibility)'
/** Les adresses signées durent 1 h ; on les renouvelle un peu avant. */
const URL_SECONDS = 3600

export const MAX_FILE_BYTES = 10 * 1024 * 1024
export const ATTACHMENT_HINT = 'PDF, images, Word, Excel · 10 Mo maximum'

type FileFamily = 'image' | 'pdf' | 'word' | 'excel'
const TYPES: Record<string, { mime: string; family: FileFamily }> = {
  pdf: { mime: 'application/pdf', family: 'pdf' },
  png: { mime: 'image/png', family: 'image' },
  jpg: { mime: 'image/jpeg', family: 'image' },
  jpeg: { mime: 'image/jpeg', family: 'image' },
  gif: { mime: 'image/gif', family: 'image' },
  webp: { mime: 'image/webp', family: 'image' },
  doc: { mime: 'application/msword', family: 'word' },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', family: 'word' },
  xls: { mime: 'application/vnd.ms-excel', family: 'excel' },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', family: 'excel' },
}
/** Attribut `accept` du sélecteur de fichiers. */
export const ACCEPT = Object.keys(TYPES).map((e) => `.${e}`).join(',')

const extensionOf = (name: string) => (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? '').toLowerCase()

export function fileFamily(a: TicketAttachment): FileFamily | 'lien' {
  if (a.kind === 'lien') return 'lien'
  return Object.values(TYPES).find((t) => t.mime === a.mime_type)?.family ?? 'pdf'
}

/** « 412 Ko », « 1,2 Mo ». */
export function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`
  return `${(bytes / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`
}

export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** Raison lisible si le fichier ne peut pas être joint, sinon `null`. Le bucket fait le même contrôle côté serveur. */
export function fileProblem(file: File): string | null {
  if (!TYPES[extensionOf(file.name)]) return `« ${file.name} » : ce type de fichier n’est pas accepté (${ATTACHMENT_HINT}).`
  if (file.size > MAX_FILE_BYTES) return `« ${file.name} » est trop lourd (${formatSize(file.size)}, 10 Mo maximum).`
  if (file.size === 0) return `« ${file.name} » est vide.`
  return null
}

export interface UploadedFile {
  path: string
  name: string
}

/** Dépose un fichier dans le bucket privé. Il n'apparaît sur le ticket qu'une fois rattaché (`attachFiles`). */
export async function uploadFile(ticketId: string, file: File): Promise<UploadedFile> {
  const ext = extensionOf(file.name)
  const path = `${ticketId}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: TYPES[ext].mime, upsert: false })
  if (error) throw new Error(frenchError(error, `« ${file.name} » n’a pas pu être envoyé. Réessayez.`))
  // Le nom garde son extension même s'il est très long.
  const name = file.name.length > 200 ? `${file.name.slice(0, 195 - ext.length)}….${ext}` : file.name
  return { path, name }
}

/** Efface des fichiers qui ne sont plus rattachés. Un échec est sans gravité : le nettoyage de la nuit s'en charge. */
export async function discardFiles(paths: string[]): Promise<void> {
  if (paths.length === 0) return
  await supabase.storage.from(BUCKET).remove(paths).catch(() => undefined)
}

export async function attachFiles(ticketId: string, authorId: string, files: UploadedFile[], commentId: string | null = null): Promise<void> {
  if (files.length === 0) return
  const { error } = await supabase
    .from('ticket_attachments')
    .insert(files.map((f) => ({ ticket_id: ticketId, comment_id: commentId, kind: 'fichier', name: f.name, storage_path: f.path, author_id: authorId })))
  if (error) {
    void discardFiles(files.map((f) => f.path))
    throw new Error(frenchError(error, 'Les pièces jointes n’ont pas pu être ajoutées. Réessayez.'))
  }
}

export async function attachLink(ticketId: string, authorId: string, url: string, name: string): Promise<void> {
  const { error } = await supabase.from('ticket_attachments').insert({ ticket_id: ticketId, kind: 'lien', name, url, author_id: authorId })
  if (error) throw new Error(frenchError(error, 'Le lien n’a pas pu être ajouté. Réessayez.'))
}

/** Supprime la pièce, puis son fichier. */
export async function deleteAttachment(a: TicketAttachment): Promise<void> {
  const { data, error } = await supabase.from('ticket_attachments').delete().eq('id', a.id).select('id')
  if (error) throw new Error(frenchError(error, 'La pièce jointe n’a pas pu être supprimée. Réessayez.'))
  if (!data?.length) throw new Error('Seules la personne qui a ajouté cette pièce et les super admins peuvent la supprimer.')
  if (a.storage_path) await discardFiles([a.storage_path])
}

/** Adresse à ouvrir : images et PDF s'affichent dans un onglet, Word et Excel se téléchargent sous leur vrai nom. */
function openUrl(a: TicketAttachment, signed: string): string {
  const family = fileFamily(a)
  return family === 'word' || family === 'excel' ? `${signed}&download=${encodeURIComponent(a.name)}` : signed
}

/** Pièces jointes d'un ticket (celles que la personne a le droit de voir), avec une adresse signée par fichier. */
export function useTicketAttachments(ticketId: string | undefined) {
  const [items, setItems] = useState<TicketAttachment[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const request = useRef(0)

  const reload = useCallback(async () => {
    if (!ticketId) return
    const mine = ++request.current
    const { data, error: loadError } = await supabase.from('ticket_attachments').select(COLUMNS).eq('ticket_id', ticketId).order('created_at', { ascending: true })
    if (mine !== request.current) return
    setLoading(false)
    if (loadError) return setError(frenchError(loadError, 'Impossible de charger les pièces jointes.'))
    const rows = data as unknown as TicketAttachment[]
    const paths = rows.flatMap((a) => (a.storage_path ? [a.storage_path] : []))
    const signed = paths.length ? await supabase.storage.from(BUCKET).createSignedUrls(paths, URL_SECONDS) : null
    if (mine !== request.current) return
    const urls = new Map((signed?.data ?? []).map((s) => [s.path, s.signedUrl]))
    setError(signed?.error ? 'Les fichiers ne peuvent pas être ouverts pour le moment. Rechargez la page.' : null)
    setItems(
      rows.map((a) => {
        const file = a.storage_path ? urls.get(a.storage_path) : undefined
        return { ...a, href: a.kind === 'lien' ? a.url : file ? openUrl(a, file) : null, preview: file && fileFamily(a) === 'image' ? file : null }
      }),
    )
  }, [ticketId])

  useEffect(() => {
    setItems([])
    setLoading(true)
    void reload()
    const timer = window.setInterval(() => void reload(), (URL_SECONDS - 600) * 1000)
    return () => window.clearInterval(timer)
  }, [reload])
  useRealtimeRefresh(`pieces-${ticketId ?? 'aucun'}`, ['ticket_attachments'], () => void reload())

  return { items, error, loading, reload }
}
