import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { SprintStatBox } from '../components/tickets/SprintSummary'
import { Alert, Badge, Button, Card, EmptyState, IssueTypeBadge, Loader, PageHeader, PointsBadge, StatusBadge } from '../components/ui'
import { frenchError } from '../lib/errors'
import { formatDay, plural } from '../lib/format'
import { SPRINT_COLUMNS, sprintRangeText } from '../lib/sprints'
import { supabase } from '../lib/supabase'
import { formatTotal } from '../lib/timesheet'
import type { Sprint, SprintReport } from '../types'

/** Rapport d'un sprint terminé : la photo prise par la base à la clôture, qui ne change plus ensuite. */
export function SprintReportPage() {
  const { projectId, sprintId } = useParams()
  const [sprint, setSprint] = useState<(Sprint & { project: { name: string } | null }) | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    const { data, error: loadError } = await supabase.from('sprints').select(`${SPRINT_COLUMNS}, project:projects(name)`).eq('id', sprintId ?? '').eq('project_id', projectId ?? '').maybeSingle()
    if (loadError && loadError.code !== '22P02') setError(frenchError(loadError, 'Impossible de charger ce rapport.'))
    setSprint(data as unknown as typeof sprint)
    setLoading(false)
  }, [projectId, sprintId])
  useEffect(() => {
    void load()
  }, [load])

  const back = `/projets/${projectId}?vue=backlog`
  if (loading) return <Loader label="Chargement du rapport…" />
  if (error)
    return (
      <div>
        <Alert tone="error">{error}</Alert>
        <Button variant="secondary" className="mt-4" onClick={() => void load()}>
          Réessayer
        </Button>
      </div>
    )
  const report = sprint?.report
  if (!sprint || !report)
    return (
      <EmptyState
        title="Rapport introuvable"
        description="Ce sprint n’existe pas, n’est pas terminé, ou vous n’y avez pas accès."
        action={
          <Link to={back} className="text-sm font-semibold text-periwinkle-pressed hover:underline">
            ← Retour au backlog
          </Link>
        }
      />
    )
  const done = report.tickets.filter((t) => t.status === 'fait')
  const left = report.tickets.filter((t) => t.status !== 'fait')
  return (
    <div className="space-y-6">
      <div>
        <Link to={back} className="mb-3 inline-block text-sm font-semibold text-periwinkle-pressed hover:underline">
          ← {sprint.project?.name ?? 'Projet'} · Backlog
        </Link>
        <PageHeader
          title={`Rapport · ${sprint.name}`}
          description={
            <>
              {sprint.start_date && sprint.end_date && `Prévu ${sprintRangeText(sprint.start_date, sprint.end_date)}. `}
              {sprint.completed_at && `Terminé le ${formatDay(sprint.completed_at).replace(/\.$/, '')}.`}
            </>
          }
          actions={<Badge>Terminé</Badge>}
        />
        {sprint.goal && (
          <p className="mt-3 whitespace-pre-wrap [overflow-wrap:anywhere]">
            <strong className="text-heading">Objectif :</strong> {sprint.goal}
          </p>
        )}
      </div>
      <Card>
        <dl className="grid gap-3 sm:grid-cols-3">
          <SprintStatBox label="Story points terminés" value={String(report.done_points)} suffix={`/ ${report.total_points}`} />
          <SprintStatBox label="Tickets terminés" value={`${report.done_tickets} sur ${report.total_tickets}`} />
          <SprintStatBox label="Temps passé" value={formatTotal(report.spent_minutes)} hint={report.planned_minutes > 0 ? `sur ${formatTotal(report.planned_minutes)} prévues` : 'aucun temps prévu'} />
        </dl>
      </Card>
      <ReportList title={`Terminés · ${done.length}`} items={done} projectId={projectId!} empty="Aucun ticket terminé pendant ce sprint." />
      <ReportList
        title={`Non terminés · ${left.length}`}
        note={report.moved_to ? `${left.length > 1 ? 'Déplacés' : 'Déplacé'} vers « ${report.moved_to} » à la clôture.` : undefined}
        items={left}
        projectId={projectId!}
        empty="Tous les tickets ont été terminés."
      />
      <p className="text-xs text-muted">Ce rapport est une photo prise à la clôture du sprint : statuts et titres ne changent plus. {plural(report.total_tickets, 'ticket')}, sous-tâches comprises dans leur parent.</p>
    </div>
  )
}

function ReportList({ title, note, items, projectId, empty }: { title: string; note?: string; items: SprintReport['tickets']; projectId: string; empty: string }) {
  return (
    <Card>
      <h2 className="text-lg">{title}</h2>
      {note && items.length > 0 && <p className="mt-1 text-sm text-muted">{note}</p>}
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {items.map((t) => (
            <li key={t.number} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5">
              <IssueTypeBadge type={t.type} />
              <Link to={`/projets/${projectId}/tickets/${t.number}`} className="min-w-0 flex-1 basis-56 font-semibold text-heading [overflow-wrap:anywhere] hover:underline">
                <span className="text-sm text-muted">#{t.number}</span> {t.title}
              </Link>
              <PointsBadge points={t.points} />
              <StatusBadge status={t.status} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
