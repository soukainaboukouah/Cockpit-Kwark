import { AlertTriangle, Clock, Inbox, LayoutDashboard, OctagonAlert, Ticket as TicketIcon } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { BarChart } from '../components/charts/BarChart'
import { ChartCard } from '../components/charts/ChartCard'
import { LineChart } from '../components/charts/LineChart'
import { Alert, Button, EmptyState, Loader, PageHeader, SelectField } from '../components/ui'
import { cx } from '../components/ui/cx'
import { fetchDashboard, formatTotal, longDay, monthLabel, shortDay } from '../lib/dashboard'
import type { DashboardData } from '../lib/dashboard'
import { plural } from '../lib/format'
import { supabase } from '../lib/supabase'
import { PROJECT_COLUMNS } from '../lib/tickets'
import { useRealtimeRefresh } from '../lib/useRealtimeRefresh'
import type { Project } from '../types'

const num = new Intl.NumberFormat('fr-FR')
const clock = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  tone = 'default',
  to,
}: {
  icon: LucideIcon
  label: string
  value: string
  hint: string
  tone?: 'default' | 'danger'
  to?: string
}) {
  const body = (
    <>
      <span className="flex items-start gap-2 text-sm font-semibold text-muted sm:min-h-10">
        <Icon className={cx('mt-0.5 h-4 w-4 shrink-0', tone === 'danger' ? 'text-danger-ink' : 'text-periwinkle-pressed')} aria-hidden="true" />
        <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
      </span>
      <span className={cx('mt-3 block text-4xl font-bold tracking-tight tabular-nums', tone === 'danger' ? 'text-danger-ink' : 'text-navy')}>{value}</span>
      <span className={cx('mt-1 block text-xs [overflow-wrap:anywhere]', tone === 'danger' ? 'font-semibold text-danger-ink' : 'text-muted')}>{hint}</span>
    </>
  )
  const base = 'block h-full rounded-card border p-5 shadow-card'
  if (to) {
    return (
      <Link to={to} className={cx(base, 'transition-colors', tone === 'danger' ? 'border-danger bg-danger-soft hover:bg-white' : 'border-line bg-white hover:border-periwinkle-pressed')}>
        {body}
      </Link>
    )
  }
  return <div className={cx(base, 'border-line bg-white')}>{body}</div>
}

/** « Tableau de bord » : 5 indicateurs, 3 graphiques, filtre par projet, mise à jour en direct. */
export function DashboardPage() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'super_admin'
  const [projects, setProjects] = useState<Project[]>([])
  const [projectId, setProjectId] = useState<string>('all')
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const latest = useRef(0)

  const load = useCallback(async () => {
    const run = ++latest.current
    try {
      const result = await fetchDashboard(projectId === 'all' ? null : projectId)
      if (run !== latest.current) return // une réponse plus récente a déjà été reçue
      setData(result)
      setUpdatedAt(new Date())
      setError(null)
    } catch (e) {
      if (run !== latest.current) return
      setError(e instanceof Error ? e.message : 'Impossible de charger le tableau de bord.')
    }
    setLoading(false)
  }, [projectId])

  useEffect(() => {
    setLoading(true)
    void load()
  }, [load])

  useEffect(() => {
    void supabase
      .from('projects')
      .select(PROJECT_COLUMNS)
      .order('name')
      .then(({ data: rows }) => setProjects((rows ?? []) as unknown as Project[]))
  }, [])

  // Temps réel : une demande du helpdesk, un ticket qui change ou des heures saisies mettent les chiffres à jour.
  useRealtimeRefresh('dashboard', ['tickets', 'time_entries'], () => void load())

  const projectParam = projectId === 'all' ? '' : `&projet=${projectId}`
  const monthName = data ? monthLabel(data.month_start) : ''

  const openRows = useMemo(
    () => (data?.open_by_project ?? []).map((r) => ({ key: r.project_id, label: r.name, value: r.open, valueText: plural(r.open, 'ticket ouvert'), shortText: String(r.open) })),
    [data],
  )
  const hourRows = useMemo(
    () =>
      (data?.hours_by_project ?? []).map((r) => ({
        key: r.project_id ?? 'hors-projet',
        label: r.name,
        value: r.minutes,
        valueText: formatTotal(r.minutes),
        shortText: formatTotal(r.minutes),
      })),
    [data],
  )
  const weekRows = useMemo(
    () =>
      (data?.weekly ?? []).map((w) => ({
        key: w.week_start,
        label: shortDay(w.week_start),
        fullLabel: `Semaine du ${longDay(w.week_start)}`,
        a: w.created,
        b: w.resolved,
      })),
    [data],
  )

  const totalOpen = openRows.reduce((s, r) => s + r.value, 0)
  const totalMinutes = hourRows.reduce((s, r) => s + r.value, 0)
  const totalCreated = weekRows.reduce((s, r) => s + r.a, 0)
  const totalResolved = weekRows.reduce((s, r) => s + r.b, 0)

  const scopeText = isAdmin ? 'Tous les projets et toute l’équipe.' : 'Vos projets et vos propres heures.'

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tableau de bord"
        description={
          <>
            {scopeText} Les chiffres se mettent à jour en direct{updatedAt ? ` (dernière mise à jour à ${clock.format(updatedAt)})` : ''}.
          </>
        }
        actions={
          <SelectField label="Filtrer par projet" hideLabel value={projectId} onChange={(e) => setProjectId(e.target.value)} className="w-full sm:w-64">
            <option value="all">{isAdmin ? 'Tous les projets' : 'Tous mes projets'}</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.status === 'archive' ? ' (archivé)' : ''}
              </option>
            ))}
          </SelectField>
        }
      />

      {loading && <Loader label="Chargement du tableau de bord…" />}

      {error && (
        <div className="space-y-3">
          <Alert tone="error">{error}</Alert>
          <Button
            variant="secondary"
            onClick={() => {
              setLoading(true)
              void load()
            }}
          >
            Réessayer
          </Button>
        </div>
      )}

      {data && !loading && (
        <>
          <section aria-label="Indicateurs clés" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <StatCard icon={TicketIcon} label="Tickets ouverts" value={num.format(data.cards.open)} hint="À faire, en cours ou bloqués" />
            <StatCard icon={Inbox} label="Nouvelles demandes de la semaine" value={num.format(data.cards.new_requests_week)} hint="Reçues par le helpdesk depuis lundi" />
            <StatCard icon={AlertTriangle} label="Tickets urgents ouverts" value={num.format(data.cards.urgent_open)} hint="Priorité urgente, pas encore faits" />
            <StatCard
              icon={OctagonAlert}
              label="Tickets bloqués"
              value={num.format(data.cards.blocked)}
              hint="Voir la liste des tickets bloqués"
              tone={data.cards.blocked > 0 ? 'danger' : 'default'}
              to={`/tickets?statut=bloque${projectParam}`}
            />
            <StatCard
              icon={Clock}
              label={isAdmin ? 'Heures saisies ce mois-ci (équipe)' : 'Mes heures saisies ce mois-ci'}
              value={formatTotal(data.cards.month_minutes)}
              hint={monthName}
            />
          </section>

          <section aria-label="Graphiques" className="grid gap-4 lg:grid-cols-2">
            <ChartCard
              title="Tickets ouverts par projet"
              description="Nombre de tickets pas encore faits dans chaque projet."
              summary={
                openRows.length === 0
                  ? 'Aucun projet à afficher.'
                  : `Tickets ouverts par projet, ${plural(totalOpen, 'ticket')} au total : ${openRows.map((r) => `${r.label}, ${r.value}`).join(' ; ')}.`
              }
              table={
                <>
                  <thead className="border-b border-line text-muted">
                    <tr>
                      <th scope="col" className="py-2 pr-4 font-semibold">Projet</th>
                      <th scope="col" className="py-2 text-right font-semibold">Tickets ouverts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {openRows.map((r) => (
                      <tr key={r.key}>
                        <th scope="row" className="py-2 pr-4 font-normal [overflow-wrap:anywhere]">{r.label}</th>
                        <td className="py-2 text-right tabular-nums">{r.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </>
              }
            >
              {openRows.length === 0 ? (
                <EmptyState icon={LayoutDashboard} title="Aucun projet à afficher" description="Les projets dont vous êtes membre apparaîtront ici." className="py-8" />
              ) : totalOpen === 0 ? (
                <EmptyState icon={TicketIcon} title="Aucun ticket ouvert" description="Tous les tickets de ces projets sont faits." className="py-8" />
              ) : (
                <BarChart data={openRows} axisTitle="Nombre de tickets ouverts" integer />
              )}
            </ChartCard>

            <ChartCard
              title={`Heures par projet · ${monthName}`}
              description={isAdmin ? 'Heures saisies par toute l’équipe ce mois-ci.' : 'Vos heures saisies ce mois-ci.'}
              summary={
                hourRows.length === 0
                  ? 'Aucune heure saisie ce mois-ci.'
                  : `Heures saisies ce mois-ci, ${formatTotal(totalMinutes)} au total : ${hourRows.map((r) => `${r.label}, ${r.valueText}`).join(' ; ')}.`
              }
              table={
                <>
                  <thead className="border-b border-line text-muted">
                    <tr>
                      <th scope="col" className="py-2 pr-4 font-semibold">Projet</th>
                      <th scope="col" className="py-2 text-right font-semibold">Heures</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {hourRows.map((r) => (
                      <tr key={r.key}>
                        <th scope="row" className="py-2 pr-4 font-normal [overflow-wrap:anywhere]">{r.label}</th>
                        <td className="py-2 text-right tabular-nums">{r.valueText}</td>
                      </tr>
                    ))}
                  </tbody>
                </>
              }
            >
              {hourRows.length === 0 ? (
                <EmptyState icon={Clock} title="Aucune heure saisie ce mois-ci" description="Les heures de la feuille de temps apparaîtront ici." className="py-8" />
              ) : (
                <BarChart data={hourRows} axisTitle="Heures saisies (h)" barClass="bg-navy-active" scaleValue={(m) => m / 60} tickText={(h) => String(h).replace('.', ',')} />
              )}
            </ChartCard>

            <ChartCard
              className="lg:col-span-2"
              title="Tickets créés et résolus par semaine"
              description="Les 8 dernières semaines (du lundi au dimanche). Quand la courbe « résolus » rejoint « créés », l’équipe suit le rythme des demandes."
              summary={`Tickets créés et résolus par semaine, sur 8 semaines : ${totalCreated} créés et ${totalResolved} résolus au total. ${weekRows
                .map((r) => `${r.fullLabel} : ${r.a} créés, ${r.b} résolus`)
                .join(' ; ')}.`}
              table={
                <>
                  <thead className="border-b border-line text-muted">
                    <tr>
                      <th scope="col" className="py-2 pr-4 font-semibold">Semaine du lundi</th>
                      <th scope="col" className="py-2 pr-4 text-right font-semibold">Créés</th>
                      <th scope="col" className="py-2 text-right font-semibold">Résolus</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {weekRows.map((r) => (
                      <tr key={r.key}>
                        <th scope="row" className="py-2 pr-4 font-normal">{r.fullLabel.replace('Semaine du ', '')}</th>
                        <td className="py-2 pr-4 text-right tabular-nums">{r.a}</td>
                        <td className="py-2 text-right tabular-nums">{r.b}</td>
                      </tr>
                    ))}
                  </tbody>
                </>
              }
            >
              {totalCreated + totalResolved === 0 ? (
                <EmptyState icon={TicketIcon} title="Aucun ticket sur les 8 dernières semaines" description="Les courbes apparaîtront dès qu’un ticket sera créé ou résolu." className="py-8" />
              ) : (
                <LineChart data={weekRows} aName="Créés" bName="Résolus" yTitle="Nombre de tickets" xTitle="Semaine (date du lundi)" />
              )}
            </ChartCard>
          </section>
        </>
      )}
    </div>
  )
}
