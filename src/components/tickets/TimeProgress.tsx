import { progressOf } from '../../lib/ticketFiche'
import { formatTotal } from '../../lib/timesheet'

/** « Temps passé sur temps prévu » : barre + phrase (la couleur n'est jamais seule à porter l'information). */
export function TimeProgress({ spent, estimate }: { spent: number; estimate: number | null }) {
  if (!estimate) {
    return (
      <div>
        <p className="text-sm font-semibold text-heading">Temps passé</p>
        <p className="mt-0.5 text-sm">{formatTotal(spent)}</p>
        <p className="text-xs text-muted">Aucun temps prévu : renseignez-le pour suivre l’avancement.</p>
      </div>
    )
  }
  const p = progressOf(spent, estimate)
  return (
    <div>
      <p className="text-sm font-semibold text-heading">Temps passé sur prévu</p>
      <div
        role="progressbar"
        aria-label="Temps passé sur temps prévu"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, p.percent)}
        aria-valuetext={`${formatTotal(spent)} sur ${formatTotal(estimate)} prévues, ${p.percent} %`}
        className="mt-2 h-2.5 overflow-hidden rounded-badge bg-neutral-soft"
      >
        <div className={`h-full rounded-badge ${p.over ? 'bg-danger-ink' : 'bg-action'}`} style={{ width: `${p.width}%` }} />
      </div>
      <p className="mt-1.5 text-sm">
        <strong>{formatTotal(spent)}</strong> sur {formatTotal(estimate)} prévues <span className="text-muted">({p.percent} %)</span>
      </p>
      {p.over && <p className="text-sm font-semibold text-danger-ink">Dépassé de {formatTotal(p.overBy)}</p>}
    </div>
  )
}
