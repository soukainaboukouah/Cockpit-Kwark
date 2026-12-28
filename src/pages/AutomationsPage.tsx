import { CalendarClock, Paperclip, Play, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { DateText, Badge, Button, Card, ConfirmModal, EmptyState, ErrorState, PageHeader, SkeletonRows, useToast, type BadgeTone } from '../components/ui'
import { edgeFunctionError, frenchError } from '../lib/errors'
import { plural } from '../lib/format'
import { supabase } from '../lib/supabase'

interface RunRow {
  id: string
  task: string
  trigger: 'planifie' | 'manuel'
  status: 'ok' | 'partiel' | 'echec'
  result: string
  people_count: number
  emails_sent: number
  emails_failed: number
  created_at: string
  starter: { full_name: string | null; email: string } | null
}

const TASK_LABELS: Record<string, string> = {
  relance_feuilles_de_temps: 'Relance des feuilles de temps',
  purge_corbeille: 'Purge de la corbeille',
  nettoyage_pieces_jointes: 'Nettoyage des pièces jointes',
}
const STATUS: Record<RunRow['status'], { label: string; tone: BadgeTone }> = {
  ok: { label: 'Réussie', tone: 'success' },
  partiel: { label: 'Partielle', tone: 'warning' },
  echec: { label: 'Échec', tone: 'danger' },
}
const COLUMNS = 'id, task, trigger, status, result, people_count, emails_sent, emails_failed, created_at, starter:profiles!automation_runs_started_by_fkey(full_name, email)'

/** Administration → Automatisations : tâche planifiée, bouton « Lancer maintenant » et journal des exécutions. */
export function AutomationsPage() {
  const toast = useToast()
  const [rows, setRows] = useState<RunRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [confirmingPurge, setConfirmingPurge] = useState(false)

  const load = useCallback(async () => {
    setError(null)
    const { data, error: err } = await supabase.from('automation_runs').select(COLUMNS).order('created_at', { ascending: false }).limit(200)
    if (err) setError(frenchError(err, 'Impossible de charger le journal des automatisations.'))
    else setRows(data as unknown as RunRow[])
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const runNow = async () => {
    const { data, error: err } = await supabase.functions.invoke('timesheet-reminders', { body: {} })
    if (err) throw new Error(await edgeFunctionError(err))
    toast.success((data as { result?: string } | null)?.result ?? 'La relance a été lancée.')
    await load()
  }

  const [cleaning, setCleaning] = useState(false)
  const cleanNow = async () => {
    setCleaning(true)
    const { data, error: err } = await supabase.functions.invoke('cleanup-attachments', { body: {} })
    if (err) toast.error(await edgeFunctionError(err))
    else toast.success((data as { result?: string } | null)?.result ?? 'Le nettoyage est terminé.')
    setCleaning(false)
    await load()
  }

  const purgeNow = async () => {
    const { data, error: err } = await supabase.rpc('purge_expired_trash', { p_trigger: 'manuel' })
    if (err) throw new Error(frenchError(err, 'La purge n’a pas pu être lancée. Réessayez.'))
    const n = typeof data === 'number' ? data : 0
    toast.success(n === 0 ? 'Rien à purger : aucun ticket n’a plus de 30 jours dans la corbeille.' : `${plural(n, 'ticket supprimé', 'tickets supprimés')} définitivement.`)
    await load()
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Automatisations" description="Les tâches que KBoard exécute seul, et le journal de chacune de leurs exécutions." />

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-2xl">
            <h2 className="flex items-center gap-2 text-lg">
              <CalendarClock className="size-5 text-periwinkle-pressed" aria-hidden="true" />
              Relance des feuilles de temps
            </h2>
            <p className="mt-2 text-sm text-muted">
              Chaque <strong className="text-ink">vendredi à 16 h</strong> (heure de Paris), KBoard relance par notification et par e-mail les
              personnes qui n’ont pas soumis leur semaine, même si leurs heures sont complètes. Les comptes de démonstration sont ignorés.
            </p>
          </div>
          <Button onClick={() => setConfirming(true)}>
            <Play className="size-4" aria-hidden="true" />
            Lancer maintenant
          </Button>
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-2xl">
            <h2 className="flex items-center gap-2 text-lg">
              <Trash2 className="size-5 text-periwinkle-pressed" aria-hidden="true" />
              Purge de la corbeille
            </h2>
            <p className="mt-2 text-sm text-muted">
              Chaque nuit, KBoard supprime définitivement les tickets restés <strong className="text-ink">plus de 30 jours</strong> dans la corbeille,
              avec leurs commentaires et leurs notifications.
            </p>
          </div>
          <Button variant="secondary" onClick={() => setConfirmingPurge(true)}>
            <Play className="size-4" aria-hidden="true" />
            Lancer maintenant
          </Button>
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-2xl">
            <h2 className="flex items-center gap-2 text-lg">
              <Paperclip className="size-5 text-periwinkle-pressed" aria-hidden="true" />
              Nettoyage des pièces jointes
            </h2>
            <p className="mt-2 text-sm text-muted">
              Chaque nuit, KBoard efface les fichiers dont le ticket ou la note a été <strong className="text-ink">supprimé définitivement</strong>.
              Les pièces jointes des tickets existants, corbeille comprise, ne sont jamais touchées.
            </p>
          </div>
          <Button variant="secondary" loading={cleaning} onClick={() => void cleanNow()}>
            {!cleaning && <Play className="size-4" aria-hidden="true" />}
            Lancer maintenant
          </Button>
        </div>
      </Card>

      <section aria-labelledby="runs-title" className="space-y-3">
        <h2 id="runs-title" className="text-lg">Journal des exécutions</h2>
        {loading && <SkeletonRows rows={4} label="Chargement du journal…" />}
        {error && <ErrorState message={error} onRetry={() => { setLoading(true); void load() }} />}
        {!loading && !error && rows.length === 0 && (
          <EmptyState icon={CalendarClock} title="Aucune exécution pour l’instant" description="La première apparaîtra vendredi à 16 h, ou dès que vous cliquerez sur « Lancer maintenant »." />
        )}
        {!loading && !error && rows.length > 0 && (
          <Card padding="none" className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <caption className="sr-only">Exécutions des automatisations, de la plus récente à la plus ancienne ({plural(rows.length, 'ligne')})</caption>
              <thead className="border-b border-line text-muted">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">Date</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Tâche</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Déclenchement</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Résultat</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">E-mails envoyés</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 whitespace-nowrap"><DateText value={r.created_at} withTime /></td>
                    <td className="px-4 py-3">{TASK_LABELS[r.task] ?? r.task}</td>
                    <td className="px-4 py-3">
                      {r.trigger === 'planifie' ? 'Planifié' : `Manuel${r.starter ? ` (${r.starter.full_name?.trim() || r.starter.email})` : ''}`}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
                      <p className="mt-1 max-w-sm text-xs text-muted [overflow-wrap:anywhere]">{r.result}</p>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {r.task === 'relance_feuilles_de_temps' ? r.emails_sent : '—'}
                      {r.emails_failed > 0 && <span className="text-danger-ink"> ({r.emails_failed} en échec)</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </section>

      <ConfirmModal
        open={confirming}
        title="Lancer la relance maintenant ?"
        confirmLabel="Lancer la relance"
        onConfirm={runNow}
        onClose={() => setConfirming(false)}
      >
        Toutes les personnes qui n’ont pas soumis leur semaine recevront une notification et un e-mail, comme
        le vendredi à 16 h.
      </ConfirmModal>

      <ConfirmModal
        open={confirmingPurge}
        title="Lancer la purge de la corbeille ?"
        confirmLabel="Lancer la purge"
        danger
        onConfirm={purgeNow}
        onClose={() => setConfirmingPurge(false)}
      >
        Les tickets restés plus de 30 jours dans la corbeille seront supprimés définitivement. Cette action est irréversible.
      </ConfirmModal>
    </div>
  )
}
