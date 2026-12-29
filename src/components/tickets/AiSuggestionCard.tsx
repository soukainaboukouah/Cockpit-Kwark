import { Check, RefreshCw, Sparkles, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Alert, Button, Card, Loader, PriorityBadge, Select, Textarea } from '../ui'
import { CATEGORY_OPTIONS, categoryLabel, getAiSuggestion, resolveAiSuggestion, retryTriage, type AiCategory, type AiSuggestion } from '../../lib/ai'
import { frenchError } from '../../lib/errors'
import { PRIORITY_SELECT } from '../../lib/tickets'
import type { Ticket, TicketPriority } from '../../types'

// Au-delà de ce délai, une analyse « en cours » est considérée comme bloquée : on propose de la relancer.
const STALE_AFTER_MS = 3 * 60 * 1000

/**
 * Encadré « Suggestion de l'IA » de la fiche ticket.
 * L'IA ne fait que proposer : le ticket ne change que lorsqu'une personne clique sur « Valider ».
 * `onDraft` communique le brouillon (proposé, validé ou modifié) au champ de réponse au demandeur, qui le pré-remplit.
 */
export function AiSuggestionCard({
  ticket,
  canAct,
  onChanged,
  onDraft,
}: {
  ticket: Ticket
  canAct: boolean
  onChanged: () => void
  onDraft: (draft: string | null) => void
}) {
  const status = ticket.ai_status
  const [suggestion, setSuggestion] = useState<AiSuggestion | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const [category, setCategory] = useState<AiCategory>('autre')
  const [priority, setPriority] = useState<TicketPriority>('normale')
  const [draft, setDraft] = useState('')
  const [stale, setStale] = useState(false)
  const [expanded, setExpanded] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const s = await getAiSuggestion(ticket.id)
      setSuggestion(s)
      onDraft((s?.ai_status === 'valide' || s?.ai_status === 'propose') && s.ai_draft ? s.ai_draft : null)
    } catch (e) {
      setError(frenchError(e, 'Impossible de charger la suggestion de l’IA.'))
    }
    setLoading(false)
    // onDraft vient du parent : on ne se recharge que si le ticket ou son état IA change.
  }, [ticket.id])

  useEffect(() => {
    setEditing(false)
    if (status === 'propose' || status === 'valide' || status === 'ignore') void load()
    else {
      setSuggestion(null)
      onDraft(null)
    }
  }, [status, ticket.id, ticket.updated_at, load])

  // Une analyse qui dure trop longtemps (plus de 3 minutes) est probablement perdue.
  useEffect(() => {
    if (status !== 'en_attente') return setStale(false)
    const age = Date.now() - new Date(ticket.updated_at).getTime()
    if (age >= STALE_AFTER_MS) return setStale(true)
    setStale(false)
    const timer = window.setTimeout(() => setStale(true), STALE_AFTER_MS - age)
    return () => window.clearTimeout(timer)
  }, [status, ticket.updated_at])

  if (!status) return null

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(frenchError(e, 'L’action n’a pas pu être enregistrée.'))
    }
    setBusy(false)
  }

  const relaunch = async () => {
    setBusy(true)
    setError(null)
    // Le message du serveur est déjà clair et en français (ex. « Patientez quelques secondes »).
    const message = await retryTriage(ticket.id)
    setBusy(false)
    if (message) setError(message)
    else onChanged()
  }

  const startEdit = () => {
    if (!suggestion) return
    setCategory(suggestion.ai_category ?? 'autre')
    setPriority(suggestion.ai_priority ?? 'normale')
    setDraft(suggestion.ai_draft ?? '')
    setEditing(true)
  }

  const validate = (values: { category: AiCategory; priority: TicketPriority; draft: string }) =>
    run(async () => {
      await resolveAiSuggestion(ticket.id, 'valider', values)
      setEditing(false)
      onChanged()
    })

  const ignore = () =>
    run(async () => {
      await resolveAiSuggestion(ticket.id, 'ignorer')
      onChanged()
    })

  // Une fois validée ou ignorée, la suggestion se replie en une ligne : elle ne prend plus de place sur la fiche.
  const resolved = status === 'valide' || status === 'ignore'
  if (resolved && !expanded && !editing) {
    return (
      <Card padding="none" className="border-periwinkle-soft bg-periwinkle-soft/40">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
          <Sparkles className="size-4 shrink-0 text-periwinkle-pressed" aria-hidden="true" />
          <h2 className="text-sm font-bold">Suggestion de l’IA</h2>
          <p className="min-w-0 flex-1 text-sm text-muted [overflow-wrap:anywhere]">
            {status === 'valide' ? `Validée : catégorie « ${categoryLabel(ticket.category)} » et priorité appliquées.` : 'Ignorée : le ticket n’a pas été modifié.'}
          </p>
          <Button variant="ghost" size="sm" aria-expanded={false} onClick={() => setExpanded(true)}>
            Voir le détail
          </Button>
        </div>
        {error && (
          <Alert tone="error" className="m-3 mt-0">
            {error}
          </Alert>
        )}
      </Card>
    )
  }

  return (
    <Card className="border-periwinkle-soft bg-periwinkle-soft/40">
      <div className="flex items-center gap-2">
        <Sparkles className="h-5 w-5 text-periwinkle-pressed" aria-hidden="true" />
        <h2 className="text-lg">Suggestion de l’IA</h2>
        {resolved && (
          <Button variant="ghost" size="sm" className="ml-auto" aria-expanded onClick={() => setExpanded(false)}>
            Replier
          </Button>
        )}
      </div>

      {error && (
        <Alert tone="error" className="mt-3">
          {error}
        </Alert>
      )}

      {status === 'en_attente' && (
        <div className="mt-3">
          <Loader label="Analyse en cours…" className="justify-start py-2" />
          {stale && canAct && (
            <div className="mt-2 space-y-2">
              <p className="text-sm text-muted">L’analyse met plus de temps que prévu.</p>
              <Button variant="secondary" loading={busy} onClick={() => void relaunch()}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Relancer l’analyse
              </Button>
            </div>
          )}
        </div>
      )}

      {status === 'echec' && (
        <div className="mt-3 space-y-3">
          <Alert tone="warning">L’analyse automatique n’a pas abouti. La demande reste entière : vous pouvez la traiter à la main ou relancer l’analyse.</Alert>
          {canAct && (
            <Button variant="secondary" loading={busy} onClick={() => void relaunch()}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Relancer l’analyse
            </Button>
          )}
        </div>
      )}

      {(status === 'propose' || status === 'valide' || status === 'ignore') && loading && !suggestion && <Loader label="Chargement de la suggestion…" className="justify-start py-2" />}

      {(status === 'propose' || status === 'valide' || status === 'ignore') && suggestion && !editing && (
        <div className="mt-3 space-y-4">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="font-semibold text-heading">Catégorie suggérée</dt>
              <dd className="mt-1">{categoryLabel(suggestion.ai_category) || '—'}</dd>
            </div>
            <div>
              <dt className="font-semibold text-heading">Priorité suggérée</dt>
              <dd className="mt-1">{suggestion.ai_priority ? <PriorityBadge priority={suggestion.ai_priority} /> : '—'}</dd>
            </div>
          </dl>
          {suggestion.ai_reason && (
            <div className="text-sm">
              <p className="font-semibold text-heading">Justification</p>
              <p className="mt-1 break-words">{suggestion.ai_reason}</p>
            </div>
          )}
          <div className="text-sm">
            <p className="font-semibold text-heading">Brouillon de réponse</p>
            {suggestion.ai_draft ? (
              <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere] rounded-button border border-line bg-surface p-3">{suggestion.ai_draft}</p>
            ) : (
              <p className="mt-1 text-muted">Aucun brouillon proposé pour cette demande.</p>
            )}
          </div>

          {status === 'propose' && canAct && (
            <div className="flex flex-wrap gap-2">
              <Button
                loading={busy}
                onClick={() =>
                  void validate({
                    category: suggestion.ai_category ?? 'autre',
                    priority: suggestion.ai_priority ?? ticket.priority,
                    draft: suggestion.ai_draft ?? '',
                  })
                }
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                Valider
              </Button>
              <Button variant="secondary" disabled={busy} onClick={startEdit}>
                Modifier
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => void ignore()}>
                <X className="h-4 w-4" aria-hidden="true" />
                Ignorer
              </Button>
            </div>
          )}
          {status === 'valide' && (
            <p className="text-sm font-semibold text-success-ink">
              Suggestion validée : catégorie « {categoryLabel(ticket.category)} » et priorité appliquées.
            </p>
          )}
          {status === 'ignore' && (
            <div className="space-y-2">
              <p className="text-sm text-muted">Suggestion ignorée : le ticket n’a pas été modifié.</p>
              {canAct && (
                <Button variant="secondary" loading={busy} onClick={() => void relaunch()}>
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Relancer l’analyse
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      {status === 'propose' && editing && (
        <form
          className="mt-3 space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            void validate({ category, priority, draft: draft.trim() })
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label="Catégorie" value={category} options={CATEGORY_OPTIONS} onChange={(v) => setCategory(v as AiCategory)} />
            <Select label="Priorité" value={priority} options={PRIORITY_SELECT} onChange={(v) => setPriority(v as TicketPriority)} />
          </div>
          <Textarea label="Brouillon de réponse" rows={7} value={draft} maxLength={5000} onChange={(e) => setDraft(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={busy}>
              <Check className="h-4 w-4" aria-hidden="true" />
              Valider
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => setEditing(false)}>
              Annuler
            </Button>
          </div>
        </form>
      )}
    </Card>
  )
}
