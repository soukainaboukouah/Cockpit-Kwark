import { ArchiveRestore, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { ConfirmByNumberModal } from '../components/tickets/ConfirmByNumberModal'
import { DateText, Button, Card, EmptyState, ErrorState, PageHeader, SkeletonRows, useToast } from '../components/ui'
import { plural } from '../lib/format'
import { listTrash, purgeTicket, restoreTicket, type TrashedTicket } from '../lib/trash'

/** Corbeille : tickets supprimés, restaurables pendant 30 jours. Suppression définitive : super admins seulement. */
export function TrashPage() {
  const { profile } = useAuth()
  const toast = useToast()
  const isAdmin = profile?.role === 'super_admin'
  const [rows, setRows] = useState<TrashedTicket[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [purging, setPurging] = useState<TrashedTicket | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      setRows(await listTrash())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de charger la corbeille.')
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const restore = async (t: TrashedTicket) => {
    const previous = rows
    setRows((r) => r.filter((x) => x.id !== t.id))
    try {
      await restoreTicket(t.id)
      toast.success(`Ticket n° ${t.ticket_number} restauré.`)
      // Un parent restauré ramène ses sous-tâches : on relit la corbeille.
      void load()
    } catch (e) {
      setRows(previous)
      toast.error(e instanceof Error ? e.message : 'La restauration a échoué. Réessayez.')
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Tickets"
        title="Corbeille"
        description={loading ? undefined : `${plural(rows.length, 'ticket supprimé', 'tickets supprimés')} · supprimés définitivement après 30 jours`}
        actions={
          <Link to="/tickets" className="text-sm font-semibold text-periwinkle-pressed hover:underline">
            ← Retour aux tickets
          </Link>
        }
      />
      {loading && <SkeletonRows rows={4} label="Chargement de la corbeille…" />}
      {error && <ErrorState message={error} onRetry={() => { setLoading(true); void load() }} />}
      {!loading && !error && rows.length === 0 && (
        <EmptyState icon={Trash2} title="La corbeille est vide" description="Les tickets supprimés apparaîtront ici et pourront être restaurés pendant 30 jours." />
      )}
      {!loading && !error && rows.length > 0 && (
        <Card padding="none" className="overflow-x-auto">
          <table className="w-full min-w-[46rem] text-left text-sm">
            <caption className="sr-only">Tickets supprimés, du plus récent au plus ancien</caption>
            <thead className="border-b border-line text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">N°</th>
                <th scope="col" className="px-4 py-3 font-semibold">Titre</th>
                <th scope="col" className="px-4 py-3 font-semibold">Supprimé</th>
                <th scope="col" className="px-4 py-3 font-semibold">Suppression définitive</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((t) => (
                <tr key={t.id} className="align-top">
                  <td className="px-4 py-3 font-semibold whitespace-nowrap text-muted">#{t.ticket_number}</td>
                  <td className="min-w-[14rem] px-4 py-3">
                    <p className="font-semibold text-heading [overflow-wrap:anywhere]">{t.title}</p>
                    <p className="text-xs text-muted [overflow-wrap:anywhere]">{t.project_name}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-muted">
                    <DateText value={t.deleted_at} withTime />
                    <br />
                    par {t.deleted_by_name ?? 'une personne supprimée'}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{t.days_left === 0 ? 'Aujourd’hui' : `Dans ${plural(t.days_left, 'jour')}`}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button variant="secondary" size="sm" onClick={() => void restore(t)} aria-label={`Restaurer le ticket n° ${t.ticket_number}`}>
                        <ArchiveRestore className="size-4" aria-hidden="true" />
                        Restaurer
                      </Button>
                      {isAdmin && (
                        <Button variant="danger" size="sm" onClick={() => setPurging(t)} aria-label={`Supprimer définitivement le ticket n° ${t.ticket_number}`}>
                          <Trash2 className="size-4" aria-hidden="true" />
                          Supprimer définitivement
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {purging && (
        <ConfirmByNumberModal
          open
          ticketNumber={purging.ticket_number}
          title={`Supprimer définitivement le ticket n° ${purging.ticket_number} ?`}
          confirmLabel="Supprimer définitivement"
          onClose={() => setPurging(null)}
          onConfirm={async () => {
            await purgeTicket(purging.id)
            setRows((r) => r.filter((x) => x.id !== purging.id))
            toast.success(`Ticket n° ${purging.ticket_number} supprimé définitivement.`)
          }}
        >
          Le ticket, ses commentaires et ses notifications seront effacés pour toujours. <strong>Cette action est irréversible.</strong> Les heures déjà saisies sur ce ticket sont conservées.
        </ConfirmByNumberModal>
      )}
    </div>
  )
}
