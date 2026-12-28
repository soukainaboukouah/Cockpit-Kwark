import { Clock, Pencil, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { WEEKLY_TARGET_MINUTES } from '../../lib/mywork'
import { deleteEntry } from '../../lib/timeEntries'
import { dailyTargetMinutes, formatHours, formatTimeOfDay, formatTotal, sortDayEntries, sumMinutes } from '../../lib/timesheet'
import type { TimeEntry } from '../../types'
import { Alert, Badge, Button, Card, ConfirmModal, EmptyState, Loader, useToast } from '../ui'
import { ActivityBadge } from './ActivityBadge'
import { EntryDrawer } from './EntryDrawer'
import { LockedNotice } from './WeekStatusBar'
import type { TimesheetData } from './useTimesheetData'

/** Vue Jour : les saisies de la journée, une par ligne, avec le total face à l'objectif du jour. */
export function DayView({ iso, data }: { iso: string; data: TimesheetData }) {
  const { profile } = useAuth()
  const toast = useToast()
  const { entries, projects, ticketLabels, loading, error, load, applySaved, applyDeleted, weekOf, isLocked } = data
  const locked = isLocked(iso)
  const [drawer, setDrawer] = useState<{ entry: TimeEntry | null } | null>(null)
  const [deleting, setDeleting] = useState<TimeEntry | null>(null)

  const target = dailyTargetMinutes(profile?.weekly_target_minutes ?? WEEKLY_TARGET_MINUTES)
  const dayEntries = useMemo(() => sortDayEntries(entries.filter((e) => e.work_date === iso)), [entries, iso])
  const total = sumMinutes(dayEntries)
  const percent = Math.min(100, Math.round((total / Math.max(1, target)) * 100))
  const remaining = target - total
  const projectName = (id: string | null) => (id ? (projects.find((p) => p.id === id)?.name ?? 'Projet') : null)

  const title = (e: TimeEntry) => projectName(e.project_id) ?? e.activity_label ?? 'Hors projet'
  const sub = (e: TimeEntry) => {
    if (e.ticket_id) {
      const t = ticketLabels[e.ticket_id]
      return t ? `#${t.ticket_number} · ${t.title}` : 'Ticket'
    }
    return e.project_id ? null : 'Hors projet'
  }

  if (loading) return <Loader label="Chargement de votre journée…" />
  if (error) {
    return (
      <div className="space-y-3">
        <Alert tone="error">{error}</Alert>
        <Button variant="secondary" onClick={() => void load()}>
          Réessayer
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {locked && <LockedNotice week={weekOf(iso)} />}
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-heading">Heures du jour</p>
            <p className="mt-1 text-2xl font-bold tracking-tight text-heading tabular-nums">
              {formatTotal(total)} <span className="text-base font-semibold text-muted">sur {formatTotal(target)}</span>
            </p>
          </div>
          {!locked && (
            <Button onClick={() => setDrawer({ entry: null })}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Ajouter une activité
            </Button>
          )}
        </div>
        <div
          role="progressbar"
          aria-label="Heures saisies sur l’objectif du jour"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={`${formatTotal(total)} sur ${formatTotal(target)}, ${percent} %`}
          className="mt-3 h-2.5 overflow-hidden rounded-badge bg-neutral-soft"
        >
          <div className="h-full rounded-badge bg-action" style={{ width: `${percent}%` }} />
        </div>
        <p className="mt-2 text-sm text-muted">
          {remaining > 0 ? `Il reste ${formatTotal(remaining)} pour atteindre l’objectif du jour.` : remaining === 0 ? 'Objectif du jour atteint.' : `Objectif du jour dépassé de ${formatTotal(-remaining)}.`}
        </p>
      </Card>

      {dayEntries.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="Aucune activité ce jour-là"
          description="Ajoutez ce que vous avez fait : un ticket, une réunion, une formation… Vous pouvez en ajouter autant que nécessaire."
          action={
            locked ? undefined : <Button onClick={() => setDrawer({ entry: null })}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Ajouter une activité
            </Button>
          }
        />
      ) : (
        <Card padding="none" className="overflow-hidden">
          <ul aria-label="Activités du jour" className="divide-y divide-line">
            {dayEntries.map((e) => {
              const subtitle = sub(e)
              const time = formatTimeOfDay(e.start_time)
              return (
                <li key={e.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
                  <div className="w-24 shrink-0">
                    <p className="text-lg font-bold text-heading tabular-nums">{formatTotal(e.duration_minutes)}</p>
                    <p className="text-xs text-muted">{time ? `dès ${time}` : 'sans heure de début'}</p>
                  </div>
                  <div className="min-w-0 flex-1 basis-60">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="font-semibold text-heading [overflow-wrap:anywhere]">{title(e)}</p>
                      <ActivityBadge type={e.activity_type} />
                      {e.billable && <Badge tone="success">Facturable</Badge>}
                    </div>
                    {subtitle && <p className="mt-0.5 text-sm text-muted [overflow-wrap:anywhere]">{subtitle}</p>}
                    {(e.client || e.location) && <p className="mt-0.5 text-xs text-muted [overflow-wrap:anywhere]">{[e.client, e.location].filter(Boolean).join(' · ')}</p>}
                    {e.comment && <p className="mt-1 text-sm text-ink [overflow-wrap:anywhere]">{e.comment}</p>}
                  </div>
                  {!locked && <div className="ml-auto flex shrink-0 items-center gap-1">
                    <Button variant="ghost" size="sm" onClick={() => setDrawer({ entry: e })} aria-label={`Modifier la saisie : ${title(e)}, ${formatHours(e.duration_minutes)} h`}>
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                      <span className="hidden sm:inline">Modifier</span>
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setDeleting(e)} aria-label={`Supprimer la saisie : ${title(e)}, ${formatHours(e.duration_minutes)} h`}>
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      <span className="hidden sm:inline">Supprimer</span>
                    </Button>
                  </div>}
                </li>
              )
            })}
          </ul>
          <div className="flex items-center justify-between border-t border-divider bg-page px-4 py-3 text-sm font-bold text-heading sm:px-5">
            <span>Total du jour</span>
            <span className="tabular-nums">{formatTotal(total)}</span>
          </div>
        </Card>
      )}

      <EntryDrawer
        open={drawer !== null}
        date={iso}
        entry={drawer?.entry}
        projects={projects}
        ticketLabels={ticketLabels}
        onClose={() => setDrawer(null)}
        onSaved={(saved, mode) => {
          applySaved(saved)
          setDrawer(null)
          toast.success(mode === 'edit' ? 'Saisie modifiée.' : `${formatTotal(saved.duration_minutes)} ajoutées à la journée.`)
        }}
      />

      <ConfirmModal
        open={deleting !== null}
        title="Supprimer cette saisie ?"
        confirmLabel="Supprimer"
        danger
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return
          const failure = await deleteEntry(deleting.id)
          if (failure) throw new Error(failure)
          applyDeleted(deleting.id)
          toast.success('Saisie supprimée.')
        }}
      >
        {deleting ? (
          <p>
            {title(deleting)} · {formatTotal(deleting.duration_minutes)}. Cette action ne peut pas être annulée.
          </p>
        ) : null}
      </ConfirmModal>
    </div>
  )
}
