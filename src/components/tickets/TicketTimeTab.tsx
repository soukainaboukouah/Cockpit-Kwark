import { Clock } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatTotal } from '../../lib/timesheet'
import { formatDueDate } from '../../lib/ticketFiche'
import { EmptyState } from '../ui'

export interface TicketTimeRow {
  id: string
  user_id: string
  work_date: string
  duration_minutes: number
  comment: string
  who: string
}

/** Onglet « Temps » : les heures que vous pouvez lire (les vôtres ; toutes pour une super admin) et le total du ticket. */
export function TicketTimeTab({ rows, total, isAdmin }: { rows: TicketTimeRow[]; total: number; isAdmin: boolean }) {
  const visible = rows.reduce((s, r) => s + r.duration_minutes, 0)
  return (
    <div className="space-y-3">
      <p className="text-sm">
        Total sur ce ticket : <strong>{formatTotal(total)}</strong>
        {!isAdmin && total !== visible && <span className="text-muted"> (dont {formatTotal(visible)} saisies par vous ; les heures des autres restent privées)</span>}
      </p>
      {rows.length === 0 ? (
        <EmptyState icon={Clock} title="Aucune heure visible" description="Utilisez « Saisir du temps » pour ajouter vos heures sur ce ticket." />
      ) : (
        <div className="overflow-x-auto rounded-card border border-line bg-white">
          <table className="w-full min-w-[28rem] text-left text-sm">
            <caption className="sr-only">Heures saisies sur ce ticket</caption>
            <thead className="border-b border-line text-muted">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-semibold">Date</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Personne</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Durée</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Commentaire</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 whitespace-nowrap">{formatDueDate(r.work_date)}</td>
                  <td className="px-4 py-2.5 [overflow-wrap:anywhere]">{r.who}</td>
                  <td className="px-4 py-2.5 whitespace-nowrap">{formatTotal(r.duration_minutes)}</td>
                  <td className="px-4 py-2.5 text-muted [overflow-wrap:anywhere]">{r.comment || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted">
        Pour corriger une saisie, ouvrez <Link to="/feuille-de-temps" className="font-semibold text-periwinkle-pressed underline">Ma feuille de temps</Link>.
      </p>
    </div>
  )
}
