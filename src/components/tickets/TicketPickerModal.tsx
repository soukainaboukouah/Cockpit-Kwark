import { useEffect, useState, type ReactNode } from 'react'
import { Alert, Input, IssueTypeBadge, Loader, Modal, StatusBadge } from '../ui'
import { frenchError } from '../../lib/errors'
import { supabase } from '../../lib/supabase'
import { TICKET_COLUMNS } from '../../lib/tickets'
import type { IssueType, Ticket } from '../../types'

const LIMIT = 20

/** Choix d'un ticket par son numéro ou son titre (ticket parent, ticket à lier). La base ne propose que les tickets lisibles. */
export function TicketPickerModal({
  title,
  excludeIds,
  projectId,
  types,
  projectName,
  before,
  onPick,
  onClose,
}: {
  title: string
  excludeIds: string[]
  /** Limite la recherche à un projet. */
  projectId?: string
  /** Limite la recherche à certains types. */
  types?: IssueType[]
  projectName?: (id: string) => string | null
  /** Champ affiché au-dessus de la recherche (ex. le type de lien). */
  before?: ReactNode
  /** Doit lancer une erreur (message lisible) si l'enregistrement échoue. */
  onPick: (ticket: Ticket) => Promise<void>
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Ticket[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const typeKey = types?.join(',') ?? ''
  const excludeKey = excludeIds.join(',')

  useEffect(() => {
    let cancelled = false
    // Petit délai : une seule recherche quand la personne arrête de taper.
    const timer = setTimeout(async () => {
      const q = query.trim().replace(/^#/, '')
      let request = supabase.from('tickets').select(TICKET_COLUMNS).order('updated_at', { ascending: false }).limit(LIMIT)
      if (projectId) request = request.eq('project_id', projectId)
      if (typeKey) request = request.in('issue_type', typeKey.split(','))
      if (excludeKey) request = request.not('id', 'in', `(${excludeKey})`)
      if (/^\d{1,9}$/.test(q)) request = request.or(`ticket_number.eq.${q},title.ilike.%${q}%`)
      else if (q) request = request.ilike('title', `%${q.replace(/[\\%_]/g, '\\$&')}%`)
      const { data, error: searchError } = await request
      if (cancelled) return
      if (searchError) return setError(frenchError(searchError, 'La recherche a échoué. Réessayez.'))
      setError(null)
      setResults(data as unknown as Ticket[])
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, projectId, typeKey, excludeKey])

  const pick = async (t: Ticket) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await onPick(t)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'L’enregistrement a échoué. Réessayez.')
      setBusy(false)
    }
  }

  return (
    <Modal title={title} open onClose={() => !busy && onClose()}>
      <div className="space-y-4">
        {before}
        <Input label="Rechercher un ticket" type="search" placeholder="Numéro ou titre" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus autoComplete="off" />
        {error && <Alert tone="error">{error}</Alert>}
        {results === null && !error && <Loader label="Recherche…" />}
        {results !== null && (
          <>
            <p role="status" className="sr-only">
              {results.length === 0 ? 'Aucun ticket trouvé' : `${results.length} résultats`}
            </p>
            {results.length === 0 ? (
              <p className="rounded-button border border-dashed border-divider px-4 py-6 text-center text-sm text-muted">Aucun ticket ne correspond.</p>
            ) : (
              <ul aria-label="Tickets trouvés" className="max-h-72 space-y-1 overflow-y-auto p-1">
                {results.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      aria-disabled={busy || undefined}
                      onClick={() => void pick(t)}
                      className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-field border border-line px-3 py-2 text-left text-sm hover:border-field hover:bg-page"
                    >
                      <IssueTypeBadge type={t.issue_type} />
                      <span className="min-w-0 flex-1 basis-40 font-medium text-heading [overflow-wrap:anywhere]">
                        #{t.ticket_number} · {t.title}
                        {projectName?.(t.project_id) && <span className="block text-xs font-normal text-muted">{projectName(t.project_id)}</span>}
                      </span>
                      <StatusBadge status={t.status} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
