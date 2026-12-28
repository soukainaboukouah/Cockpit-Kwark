import { Check, Send } from 'lucide-react'
import { useState } from 'react'
import { formatDay, formatDayTime } from '../../lib/format'
import { formatTotal } from '../../lib/timesheet'
import { statusOf, submitWeek, weekName } from '../../lib/timesheetWeeks'
import type { TimesheetWeek } from '../../types'
import { Alert, Button, Card, Modal, Textarea, cx, useToast } from '../ui'

type Incomplete = { iso: string; name: string; minutes: number }

/** Bandeau de la semaine : Brouillon → Soumise → Validée, total, bouton « Soumettre ma semaine », motif d'un renvoi. */
export function WeekStatusBar({
  monday,
  week,
  total,
  target,
  dailyTarget,
  incomplete,
  busy,
  future,
  onChanged,
}: {
  monday: string
  week: TimesheetWeek | null
  total: number
  target: number
  dailyTarget: number
  incomplete: Incomplete[]
  /** Une case s'enregistre ou est en erreur : on attend avant de soumettre. */
  busy: boolean
  future: boolean
  onChanged: () => Promise<void>
}) {
  const [submitting, setSubmitting] = useState(false)
  const status = statusOf(week)
  const steps = [status === 'a_corriger' ? 'À corriger' : 'Brouillon', 'Soumise', 'Validée']
  const current = status === 'validee' ? 2 : status === 'soumise' ? 1 : 0
  const open = status === 'brouillon' || status === 'a_corriger'

  return (
    <div className="space-y-3">
      <Card padding="none" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-3">
        <ol aria-label="État de la semaine" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          {steps.map((label, i) => (
            <li key={label} aria-current={i === current ? 'step' : undefined} className="flex items-center gap-2">
              {i > 0 && <span aria-hidden="true" className="h-px w-5 bg-divider" />}
              <span
                aria-hidden="true"
                className={cx('inline-flex size-6 items-center justify-center rounded-full text-xs font-bold', i < current || status === 'validee' ? 'bg-success-soft text-success-ink' : i === current ? 'bg-action text-white' : 'bg-neutral-soft text-muted')}
              >
                {i < current || status === 'validee' ? <Check className="size-3.5" /> : i + 1}
              </span>
              <span className={i === current ? 'font-semibold text-heading' : 'text-muted'}>{label}</span>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-sm text-muted">
            <span className="text-lg font-bold text-heading tabular-nums">{formatTotal(total)}</span> sur {formatTotal(target)} attendues
          </p>
          {open ? (
            <Button onClick={() => setSubmitting(true)} disabled={total === 0 || busy || future}>
              <Send className="size-4" aria-hidden="true" />
              Soumettre ma semaine
            </Button>
          ) : (
            <p className="text-sm font-medium text-heading">
              {status === 'validee'
                ? `Validée${week?.reviewer_name ? ` par ${week.reviewer_name}` : ''}${week?.reviewed_at ? `, ${formatDay(week.reviewed_at)}` : ''}`
                : `En attente de validation${week?.submitted_at ? `, soumise le ${formatDayTime(week.submitted_at)}` : ''}`}
            </p>
          )}
        </div>
      </Card>
      {status === 'a_corriger' && (
        <Alert tone="warning">
          <p className="[overflow-wrap:anywhere]">
            <strong>À corriger{week?.reviewer_name ? `, demande de ${week.reviewer_name}` : ''} :</strong> {week?.review_comment}
          </p>
          <p className="mt-1">Modifiez vos heures, puis soumettez à nouveau la semaine.</p>
        </Alert>
      )}
      {submitting && <SubmitModal monday={monday} total={total} target={target} dailyTarget={dailyTarget} incomplete={incomplete} onClose={() => setSubmitting(false)} onDone={onChanged} />}
    </div>
  )
}

/** Les deux rappels sous la grille : jours incomplets, et ce qui se passe après la soumission. */
export function WeekNotes({ incomplete, dailyTarget }: { incomplete: Incomplete[]; dailyTarget: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {incomplete.length > 0 && (
        <div className="rounded-card bg-warning-soft px-4 py-3 text-sm text-warning-ink">
          <IncompleteText incomplete={incomplete} dailyTarget={dailyTarget} /> Vous pouvez soumettre quand même et ajouter un commentaire pour votre responsable.
        </div>
      )}
      <div className="rounded-card border border-line bg-surface px-4 py-3 text-sm text-ink">
        <strong>Après la soumission</strong>, la semaine est verrouillée et part en validation. Si elle est renvoyée « À corriger », vous recevez une notification avec le motif.
      </div>
    </div>
  )
}

function IncompleteText({ incomplete, dailyTarget }: { incomplete: Incomplete[]; dailyTarget: number }) {
  if (incomplete.length === 1) {
    const d = incomplete[0]
    return (
      <>
        <strong className="first-letter:uppercase">{d.name.charAt(0).toUpperCase() + d.name.slice(1)} incomplet :</strong> {formatTotal(d.minutes)} saisies sur {formatTotal(dailyTarget)}.
      </>
    )
  }
  return (
    <>
      <strong>{incomplete.length} jours incomplets :</strong> {incomplete.map((d) => `${d.name} (${formatTotal(d.minutes)})`).join(', ')}, sur {formatTotal(dailyTarget)} par jour.
    </>
  )
}

function SubmitModal({ monday, total, target, dailyTarget, incomplete, onClose, onDone }: { monday: string; total: number; target: number; dailyTarget: number; incomplete: Incomplete[]; onClose: () => void; onDone: () => Promise<void> }) {
  const toast = useToast()
  const [comment, setComment] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      await submitWeek(monday, comment.trim())
      toast.success('Semaine soumise. Vous serez prévenu(e) de la réponse.')
      onClose()
      await onDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'La semaine n’a pas pu être soumise. Réessayez.')
      setSaving(false)
    }
  }
  return (
    <Modal open title={`Soumettre la ${weekName(monday)}`} onClose={() => !saving && onClose()}>
      <div className="space-y-4">
        <p className="text-sm">
          <strong className="text-heading">{formatTotal(total)}</strong> saisies sur {formatTotal(target)}. Une fois soumise, la semaine ne se modifie plus, sauf si elle vous est renvoyée.
        </p>
        {incomplete.length > 0 && (
          <Alert tone="warning">
            <IncompleteText incomplete={incomplete} dailyTarget={dailyTarget} />
          </Alert>
        )}
        <Textarea label="Commentaire pour votre responsable (facultatif)" rows={3} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} />
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={onClose} disabled={saving}>Annuler</Button>
          <Button onClick={() => void save()} loading={saving}>Soumettre</Button>
        </div>
      </div>
    </Modal>
  )
}

/** Rappel en lecture seule pour les vues Jour et Mois. */
export function LockedNotice({ week }: { week: TimesheetWeek | null }) {
  if (!week) return null
  return (
    <Alert tone="info">
      {week.status === 'validee' ? 'Cette semaine est validée : seule une super admin peut la rouvrir.' : 'Cette semaine est soumise : elle est verrouillée jusqu’à sa validation.'}
    </Alert>
  )
}
