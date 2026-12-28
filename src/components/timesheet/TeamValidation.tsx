import { useEffect, useRef, useState } from 'react'
import { activityLabel } from '../../lib/activityTypes'
import { frenchError } from '../../lib/errors'
import { formatDayTime, plural } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { formatTotal, sumMinutes, toISODate } from '../../lib/timesheet'
import { isLockedStatus, remindWeek, reopenWeek, reviewWeek, statusOf, WEEK_STATUS, weekName } from '../../lib/timesheetWeeks'
import type { MyProfile, TimeEntry, TimesheetWeek } from '../../types'
import { Alert, Badge, Button, Card, ConfirmModal, Input, cx, useToast } from '../ui'

type Person = Pick<MyProfile, 'id' | 'full_name' | 'email' | 'role' | 'weekly_target_minutes'>
const nameOf = (p: Person) => p.full_name?.trim() || p.email
const firstNameOf = (p: Person) => nameOf(p).split(/[\s@]/)[0]
const messageOf = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback)

/** « GoodGrades 22 h · Support 8 h · Réunions 5 h » : les trois premiers postes, puis le reste regroupé. */
function split(entries: TimeEntry[], projectName: (id: string) => string): string {
  const totals = new Map<string, number>()
  for (const e of entries) {
    const key = e.project_id ? projectName(e.project_id) : activityLabel(e.activity_type)
    totals.set(key, (totals.get(key) ?? 0) + e.duration_minutes)
  }
  const list = [...totals].sort((a, b) => b[1] - a[1])
  const rest = list.slice(3).reduce((acc, [, m]) => acc + m, 0)
  return [...list.slice(0, 3).map(([k, m]) => `${k} ${formatTotal(m)}`), ...(rest ? [`autres ${formatTotal(rest)}`] : [])].join(' · ')
}

/** Tableau de validation d'une semaine : à valider d'abord, puis à corriger, non soumises et validées. */
export function TeamValidation({
  monday,
  people,
  entries,
  weeks,
  meId,
  soleAdmin,
  projectName,
  onDetail,
  onChanged,
}: {
  monday: string
  people: Person[]
  entries: TimeEntry[]
  weeks: TimesheetWeek[]
  meId: string
  /** Une seule super admin : elle peut valider sa propre semaine (tracé dans l'historique). */
  soleAdmin: boolean
  projectName: (id: string) => string
  onDetail: (userId: string) => void
  onChanged: () => Promise<void>
}) {
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const [returning, setReturning] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState<string | null>(null)
  const [remindAll, setRemindAll] = useState(false)
  const reasonRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (returning) reasonRef.current?.querySelector('input')?.focus()
  }, [returning])
  useEffect(() => setReturning(null), [monday])

  const rows = people
    .map((p) => {
      const week = weeks.find((w) => w.user_id === p.id) ?? null
      const list = entries.filter((e) => e.user_id === p.id)
      return { person: p, week, status: statusOf(week), entries: list, total: sumMinutes(list) }
    })
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || nameOf(a.person).localeCompare(nameOf(b.person), 'fr'))
  const countOf = (...s: string[]) => rows.filter((r) => s.includes(r.status)).length
  const late = countOf('brouillon', 'a_corriger')
  // Les comptes de démonstration ne sont jamais relancés (règle de la base).
  const isDemo = (p: Person) => p.email.startsWith('demo.')
  const toRemind = rows.filter((r) => !isLockedStatus(r.status) && !isDemo(r.person)).length
  const future = monday > toISODate(new Date())

  const act = async (key: string, action: () => Promise<string>) => {
    setBusy(key)
    try {
      toast.success(await action())
    } catch (e) {
      toast.error(messageOf(e, 'L’action a échoué. Réessayez.'))
    }
    await onChanged()
    setBusy(null)
  }

  const sendBack = async (p: Person) => {
    if (!reason.trim()) return setReasonError('Indiquez ce qui est à corriger.')
    setBusy(p.id)
    try {
      await reviewWeek(p.id, monday, 'a_corriger', reason.trim())
      toast.success(`Semaine renvoyée à ${nameOf(p)}, avec le motif.`)
      setReturning(null)
      await onChanged()
    } catch (e) {
      setReasonError(messageOf(e, 'Le renvoi a échoué. Réessayez.'))
    }
    setBusy(null)
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button variant="secondary" onClick={() => setRemindAll(true)} disabled={toRemind === 0 || future}>
          Relancer les retardataires
        </Button>
      </div>
      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: 'À valider', value: String(countOf('soumise')) },
          { label: 'Validées', value: String(countOf('validee')) },
          { label: 'Non soumises', value: String(late), warn: late > 0 },
          { label: 'Heures de l’équipe', value: formatTotal(sumMinutes(entries)) },
        ].map((c) => (
          <div key={c.label} className="rounded-card border border-line bg-surface px-5 py-4 shadow-card">
            <dt className="text-sm text-muted">{c.label}</dt>
            <dd className={cx('mt-1 text-2xl font-bold tabular-nums', c.warn ? 'text-warning-ink' : 'text-heading')}>{c.value}</dd>
          </div>
        ))}
      </dl>

      <Card padding="none" className="overflow-hidden">
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[54rem] border-collapse text-sm">
            <caption className="sr-only">État de la semaine de chaque personne</caption>
            <thead>
              <tr className="border-b border-line bg-page text-left text-xs font-semibold text-muted">
                <th scope="col" className="px-4 py-3">Personne</th>
                <th scope="col" className="px-3 py-3">Heures</th>
                <th scope="col" className="px-3 py-3">Répartition</th>
                <th scope="col" className="px-3 py-3">Statut</th>
                <th scope="col" className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ person, week, status, entries: list, total }) => {
                const own = person.id === meId
                const name = nameOf(person)
                const line =
                  status === 'validee'
                    ? `Validée par ${week?.reviewer_name || 'une super admin'}`
                    : week?.submitted_at
                      ? `Soumise le ${formatDayTime(week.submitted_at)}`
                      : week?.reminded_at
                        ? `Relance envoyée le ${formatDayTime(week.reminded_at)}`
                        : 'Pas encore soumise'
                return [
                  <tr key={person.id} data-person={person.id} className="border-b border-line align-middle last:border-b-0">
                    <th scope="row" className="px-4 py-3 text-left font-normal">
                      <button type="button" onClick={() => onDetail(person.id)} className="max-w-56 rounded-md text-left hover:underline">
                        <span className="sr-only">Voir le détail de </span>
                        <span className="block truncate font-semibold text-heading">{name}</span>
                      </button>
                      <span className="block text-xs text-muted">{line}</span>
                      {week?.comment && status !== 'brouillon' && <span className="mt-0.5 block max-w-64 text-xs text-ink [overflow-wrap:anywhere]">« {week.comment} »</span>}
                    </th>
                    <td className={cx('px-3 py-3 font-semibold whitespace-nowrap tabular-nums', total < person.weekly_target_minutes ? 'text-warning-ink' : 'text-heading')}>
                      {formatTotal(total)}
                      {total < person.weekly_target_minutes && <span className="block text-xs font-normal">sur {formatTotal(person.weekly_target_minutes)}</span>}
                    </td>
                    <td className="px-3 py-3 text-ink [overflow-wrap:anywhere]">{total === 0 ? <span className="text-muted">Aucune heure saisie</span> : split(list, projectName)}</td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Badge tone={WEEK_STATUS[status].tone}>{WEEK_STATUS[status].label}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-2">
                        {status === 'soumise' && own && !soleAdmin && <span className="max-w-48 text-right text-xs text-muted">À valider par une autre super admin</span>}
                        {status === 'soumise' && (!own || soleAdmin) && (
                          <>
                            {!own && (
                              <Button
                                variant="secondary"
                                size="sm"
                                aria-label={`À corriger : renvoyer la semaine de ${name}`}
                                aria-expanded={returning === person.id}
                                onClick={() => {
                                  setReason('')
                                  setReasonError(null)
                                  setReturning(returning === person.id ? null : person.id)
                                }}
                              >
                                À corriger
                              </Button>
                            )}
                            <Button
                              size="sm"
                              aria-label={`Valider la semaine de ${name}`}
                              loading={busy === person.id && returning !== person.id}
                              disabled={busy !== null}
                              onClick={() =>
                                void act(person.id, async () => {
                                  await reviewWeek(person.id, monday, 'validee')
                                  return `Semaine de ${name} validée.`
                                })
                              }
                            >
                              Valider
                            </Button>
                          </>
                        )}
                        {status === 'a_corriger' && <span className="text-xs text-muted">En attente de {firstNameOf(person)}</span>}
                        {status === 'validee' && (
                          <Button variant="ghost" size="sm" aria-label={`Voir le détail : ${name}`} onClick={() => onDetail(person.id)}>
                            Voir le détail
                          </Button>
                        )}
                        {status === 'brouillon' && isDemo(person) && <span className="text-xs text-muted">Compte de démonstration</span>}
                        {status === 'brouillon' && !own && !future && !isDemo(person) && (
                          <Button
                            variant="secondary"
                            size="sm"
                            aria-label={`Relancer ${name}`}
                            loading={busy === person.id}
                            disabled={busy !== null}
                            onClick={() => void act(person.id, () => remindWeek(monday, person.email))}
                          >
                            Relancer
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>,
                  returning === person.id && status === 'soumise' && (
                    <tr key={`${person.id}-motif`} className="border-b border-line bg-page">
                      <td colSpan={5} className="px-4 py-3">
                        <div ref={reasonRef} className="flex flex-wrap items-end gap-3">
                          <div className="min-w-64 flex-1">
                            <Input
                              label={`Motif du renvoi pour ${name}`}
                              value={reason}
                              maxLength={500}
                              error={reasonError ?? undefined}
                              onChange={(e) => {
                                setReason(e.target.value)
                                setReasonError(null)
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void sendBack(person)
                                if (e.key === 'Escape') setReturning(null)
                              }}
                            />
                          </div>
                          <Button onClick={() => void sendBack(person)} loading={busy === person.id}>
                            Renvoyer à {firstNameOf(person)}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ),
                ]
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="text-xs text-muted">Une semaine validée ne peut plus être modifiée, sauf si une super admin la rouvre. Le tableau de bord et l’export CSV comptent toutes les heures saisies, validées ou non.</p>

      <ConfirmModal
        open={remindAll}
        title="Relancer les retardataires ?"
        confirmLabel="Envoyer la relance"
        onClose={() => setRemindAll(false)}
        onConfirm={async () => {
          toast.success(await remindWeek(monday))
          await onChanged()
        }}
      >
        <p>
          {plural(toRemind, 'personne n’a', 'personnes n’ont')} pas soumis la {weekName(monday)}. Chacune recevra une notification, et un e-mail si elle les accepte.
        </p>
      </ConfirmModal>
    </div>
  )
}

const ORDER = { soumise: 0, a_corriger: 1, brouillon: 2, validee: 3 }

interface WeekEvent {
  id: number
  action: 'soumise' | 'validee' | 'a_corriger' | 'rouverte'
  actor_name: string
  comment: string
  minutes: number
  self_review: boolean
  created_at: string
}
const ACTION_LABEL: Record<WeekEvent['action'], string> = { soumise: 'Soumise', validee: 'Validée', a_corriger: 'Renvoyée à corriger', rouverte: 'Rouverte' }

/** En tête du détail d'une personne : état, historique, et « Rouvrir la semaine » si elle est verrouillée. */
export function WeekDecision({ person, monday, week, onChanged }: { person: Person; monday: string; week: TimesheetWeek | null; onChanged: () => Promise<void> }) {
  const toast = useToast()
  const [events, setEvents] = useState<WeekEvent[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reopening, setReopening] = useState(false)
  const status = statusOf(week)

  useEffect(() => {
    let active = true
    void supabase
      .from('timesheet_week_events')
      .select('id, action, actor_name, comment, minutes, self_review, created_at')
      .eq('user_id', person.id)
      .eq('week_start', monday)
      .order('created_at')
      .then(({ data, error: err }) => {
        if (!active) return
        if (err) setError(frenchError(err, 'Impossible de lire l’historique.'))
        else setEvents(data as WeekEvent[])
      })
    return () => {
      active = false
    }
  }, [person.id, monday, status])

  const reopen = async () => {
    setReopening(true)
    setError(null)
    try {
      await reopenWeek(person.id, monday)
      toast.success(`Semaine de ${nameOf(person)} rouverte.`)
      await onChanged()
    } catch (e) {
      setError(messageOf(e, 'La semaine n’a pas pu être rouverte. Réessayez.'))
    }
    setReopening(false)
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Badge tone={WEEK_STATUS[status].tone}>{WEEK_STATUS[status].label}</Badge>
        {isLockedStatus(status) && (
          <Button variant="secondary" size="sm" onClick={() => void reopen()} loading={reopening}>
            Rouvrir la semaine
          </Button>
        )}
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {events && events.length > 0 && (
        <div>
          <h3 className="text-sm font-bold text-heading">Historique</h3>
          <ul className="mt-1 space-y-1 text-sm">
            {events.map((e) => (
              <li key={e.id} className="[overflow-wrap:anywhere]">
                <span className="font-semibold text-heading">{ACTION_LABEL[e.action]}</span> par {e.actor_name || 'une personne supprimée'}, {formatDayTime(e.created_at)}
                {e.action !== 'rouverte' && ` (${formatTotal(e.minutes)})`}
                {e.self_review && ' · validation de sa propre semaine (seule super admin)'}
                {e.comment && <span className="block text-muted">« {e.comment} »</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
