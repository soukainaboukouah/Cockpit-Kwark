import { useState, type FormEvent } from 'react'
import { Alert, Button, Checkbox, ChipGroup, DatePicker, Input, Modal, Textarea, cx } from '../ui'
import { plural } from '../../lib/format'
import { SPRINT_WEEKS, defaultSprintStart, nextSprintName, sprintEnd, type SprintStats, type SprintValues } from '../../lib/sprints'
import type { Sprint } from '../../types'

const message = (e: unknown) => (e instanceof Error ? e.message : 'L’enregistrement a échoué. Réessayez.')

/**
 * Démarrer un sprint (nom, durée, dates, objectif) ou modifier un sprint existant.
 * Un sprint planifié n'a pas encore de dates : elles se choisissent au démarrage.
 */
export function SprintFormModal({ sprint, stats, mode, onSubmit, onClose }: { sprint: Sprint; stats: SprintStats; mode: 'demarrer' | 'modifier'; onSubmit: (values: SprintValues) => Promise<void>; onClose: () => void }) {
  const starting = mode === 'demarrer'
  const withDates = starting || sprint.status === 'actif'
  const [name, setName] = useState(sprint.name)
  const [goal, setGoal] = useState(sprint.goal)
  const [start, setStart] = useState(sprint.start_date ?? defaultSprintStart())
  // Durée choisie ; vide quand la date de fin a été modifiée à la main.
  const [weeks, setWeeks] = useState(starting ? '2' : '')
  const [end, setEnd] = useState(sprint.end_date ?? sprintEnd(sprint.start_date ?? defaultSprintStart(), 2))
  const [error, setError] = useState<string | null>(null)
  const [nameError, setNameError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!name.trim()) return setNameError('Donnez un nom au sprint.')
    if (withDates && end < start) return setError('La date de fin doit être après la date de début.')
    setSaving(true)
    try {
      await onSubmit({ name: name.trim(), goal: goal.trim(), start_date: start, end_date: end })
    } catch (err) {
      setError(message(err))
      setSaving(false)
    }
  }
  return (
    <Modal title={starting ? 'Démarrer le sprint' : 'Modifier le sprint'} open onClose={() => !saving && onClose()}>
      <form onSubmit={(e) => void submit(e)} noValidate className="space-y-4">
        {starting && (
          <p className="text-sm">
            <strong className="text-heading">{plural(stats.tickets, 'ticket')}</strong> · {plural(stats.points, 'point')} {stats.tickets > 1 ? 'seront inclus' : 'sera inclus'} dans ce sprint.
          </p>
        )}
        <Input
          label="Nom du sprint"
          value={name}
          maxLength={80}
          required
          error={nameError}
          onChange={(e) => {
            setName(e.target.value)
            setNameError(null)
          }}
        />
        {withDates && (
          <>
            <ChipGroup
              label="Durée"
              options={SPRINT_WEEKS.map((n) => ({ value: String(n), label: plural(n, 'semaine') }))}
              value={weeks}
              onChange={(v) => {
                setWeeks(v)
                setEnd(sprintEnd(start, Number(v)))
              }}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <DatePicker
                inline
                label="Date de début"
                value={start}
                onChange={(v) => {
                  setStart(v)
                  if (weeks) setEnd(sprintEnd(v, Number(weeks)))
                }}
              />
              <DatePicker
                inline
                label="Date de fin"
                value={end}
                min={start}
                hint="Calculée selon la durée, modifiable si besoin"
                onChange={(v) => {
                  setEnd(v)
                  setWeeks('')
                }}
              />
            </div>
          </>
        )}
        <Textarea label="Objectif du sprint (facultatif)" value={goal} rows={3} maxLength={500} onChange={(e) => setGoal(e.target.value)} />
        {starting && stats.unestimated > 0 && (
          <Alert tone="warning">
            <strong>{stats.unestimated > 1 ? `${stats.unestimated} tickets ne sont pas estimés.` : '1 ticket n’est pas estimé.'}</strong> Vous pouvez démarrer quand même ; {stats.unestimated > 1 ? 'ils compteront' : 'il comptera'} 0 point dans l’avancement.
          </Alert>
        )}
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-3 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Annuler
          </Button>
          <Button type="submit" loading={saving}>
            {starting ? 'Démarrer' : 'Enregistrer'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

/** Terminer un sprint : bilan, puis destination des tickets non terminés. */
export function CompleteSprintModal({ sprint, stats, sprints, onSubmit, onClose }: { sprint: Sprint; stats: SprintStats; sprints: Sprint[]; onSubmit: (target: string, openReport: boolean) => Promise<void>; onClose: () => void }) {
  const planned = sprints.filter((s) => s.status === 'planifie').sort((a, b) => a.created_at.localeCompare(b.created_at))
  const left = stats.tickets - stats.done
  const choices = [
    ...planned.map((s, i) => ({ value: s.id, label: s.name, hint: i === 0 ? 'Le prochain sprint, déjà planifié' : 'Déjà planifié' })),
    { value: 'backlog', label: 'Backlog', hint: 'Ils seront replanifiés plus tard' },
    { value: 'nouveau', label: 'Un nouveau sprint', hint: `Créé automatiquement : ${nextSprintName(sprints)}` },
  ]
  const [target, setTarget] = useState(choices[0].value)
  const [report, setReport] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await onSubmit(left > 0 ? target : 'backlog', report)
    } catch (err) {
      setError(message(err))
      setSaving(false)
    }
  }
  return (
    <Modal title={`Terminer « ${sprint.name} »`} open onClose={() => !saving && onClose()}>
      <form onSubmit={(e) => void submit(e)} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <p className="rounded-button bg-success-soft p-3 text-success-ink">
            <span className="block text-xl font-bold">{plural(stats.done, 'ticket')}</span>
            <span className="text-xs">
              {stats.done > 1 ? 'terminés' : 'terminé'} · {plural(stats.donePoints, 'point')}
            </span>
          </p>
          <p className="rounded-button bg-neutral-soft p-3 text-muted">
            <span className="block text-xl font-bold text-heading">{plural(left, 'ticket')}</span>
            <span className="text-xs">
              {left > 1 ? 'non terminés' : 'non terminé'} · {plural(stats.points - stats.donePoints, 'point')}
            </span>
          </p>
        </div>
        {left > 0 ? (
          <fieldset className="min-w-0">
            <legend className="text-sm font-semibold text-heading">{left > 1 ? `Déplacer les ${left} tickets non terminés vers` : 'Déplacer le ticket non terminé vers'}</legend>
            <div className="mt-2 space-y-2">
              {choices.map((c) => (
                <label key={c.value} className={cx('flex cursor-pointer items-start gap-3 rounded-button border px-3 py-2.5', target === c.value ? 'border-action bg-periwinkle-soft/50' : 'border-line hover:border-field')}>
                  <input type="radio" name="destination" value={c.value} checked={target === c.value} onChange={() => setTarget(c.value)} className="mt-0.5 size-4 shrink-0 accent-action" />
                  <span className="min-w-0 text-sm">
                    <span className="block font-semibold text-heading [overflow-wrap:anywhere]">{c.label}</span>
                    <span className="text-xs text-muted">{c.hint}</span>
                  </span>
                </label>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted">Les sous-tâches suivent leur ticket parent. Le temps déjà saisi reste rattaché à {`«\u00a0${sprint.name}\u00a0»`}.</p>
          </fieldset>
        ) : (
          <p className="text-sm">Tous les tickets du sprint sont terminés.</p>
        )}
        <Checkbox label="Ouvrir le rapport du sprint après" checked={report} onChange={(e) => setReport(e.target.checked)} />
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-3 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Annuler
          </Button>
          <Button type="submit" loading={saving}>
            Terminer le sprint
          </Button>
        </div>
      </form>
    </Modal>
  )
}
