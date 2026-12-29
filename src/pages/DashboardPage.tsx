import { AlertTriangle, Clock, Inbox, LayoutDashboard, OctagonAlert, Ticket as TicketIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { BarChart } from '../components/charts/BarChart'
import { ChartCard } from '../components/charts/ChartCard'
import { LineChart } from '../components/charts/LineChart'
import { Alert, Button, EmptyState, Loader, PageHeader, Select, StatCard } from '../components/ui'
import { fetchDashboard, formatTotal, longDay, monthLabel, shortDay } from '../lib/dashboard'
import type { DashboardData } from '../lib/dashboard'
import { plural } from '../lib/format'
import { supabase } from '../lib/supabase'
import { startOfWeek, toISODate } from '../lib/timesheet'
import { PROJECT_COLUMNS } from '../lib/tickets'
import { useRealtimeRefresh } from '../lib/useRealtimeRefresh'
import type { Project } from '../types'

const num = new Intl.NumberFormat('fr-FR')
const clock = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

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
    () => (data?.open_by_project ?? []).map((r) => ({ key: r.project_id, label: r.name, value: r.open, valueText: plural(r.open, 'ticket ouvert', 'tickets ouverts'), shortText: String(r.open) })),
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
          <Select
            label="Filtrer par projet"
            hideLabel
            compact
            value={projectId}
            onChange={setProjectId}
            className="w-full sm:w-64"
            options={[
              { value: 'all', label: isAdmin ? 'Tous les projets' : 'Tous mes projets' },
              ...projects.map((p) => ({ value: p.id, label: p.name + (p.status === 'archive' ? ' (archivé)' : '') })),
            ]}
          />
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
            <StatCard
              icon={TicketIcon}
              label={data.cards.open === 1 ? 'Ticket ouvert' : 'Tickets ouverts'}
              value={num.format(data.cards.open)}
              hint="À faire, en cours ou bloqués"
              to={`/tickets?statut=ouverts${projectParam}&type=hors_epic`}
            />
            <StatCard
              icon={Inbox}
              label={data.cards.new_requests_week === 1 ? 'Nouvelle demande de la semaine' : 'Nouvelles demandes de la semaine'}
              value={num.format(data.cards.new_requests_week)}
              hint="Reçues par le helpdesk depuis lundi"
              to={`/tickets?origine=helpdesk&depuis=${toISODate(startOfWeek(new Date()))}${projectParam}&type=hors_epic`}
            />
            <StatCard
              icon={AlertTriangle}
              label={data.cards.urgent_open === 1 ? 'Ticket urgent ouvert' : 'Tickets urgents ouverts'}
              value={num.format(data.cards.urgent_open)}
              hint="Priorité urgente, pas encore faits"
              to={`/tickets?priorite=urgente&statut=ouverts${projectParam}&type=hors_epic`}
            />
            <StatCard
              icon={OctagonAlert}
              label={data.cards.blocked === 1 ? 'Ticket bloqué' : 'Tickets bloqués'}
              value={num.format(data.cards.blocked)}
              hint={data.cards.blocked === 0 ? 'Aucun ticket bloqué' : 'Voir la liste des tickets bloqués'}
              tone={data.cards.blocked > 0 ? 'danger' : 'default'}
              to={`/tickets?statut=bloque${projectParam}&type=hors_epic`}
            />
            <StatCard
              icon={Clock}
              label={isAdmin ? 'Heures saisies ce mois-ci (équipe)' : 'Mes heures saisies ce mois-ci'}
              value={formatTotal(data.cards.month_minutes)}
              hint={monthName}
              to={isAdmin ? '/feuilles-equipe' : '/feuille-de-temps'}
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
                <BarChart data={openRows} axisTitle="Nombre de tickets ouverts" />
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
                <BarChart data={hourRows} axisTitle="Heures saisies (h)" barClass="bg-chart-hours" />
              )}
            </ChartCard>

            <ChartCard
              className="lg:col-span-2"
              title="Tickets créés et résolus par semaine"
              description="Les 8 dernières semaines (du lundi au dimanche). Quand la courbe « résolus » rejoint « créés », l’équipe suit le rythme des demandes."
              summary={`Tickets créés et résolus par semaine, sur 8 semaines : ${totalCreated} ${totalCreated > 1 ? 'créés' : 'créé'} et ${totalResolved} ${totalResolved > 1 ? 'résolus' : 'résolu'} au total. ${weekRows
                .map((r) => `${r.fullLabel} : ${r.a} ${r.a > 1 ? 'créés' : 'créé'}, ${r.b} ${r.b > 1 ? 'résolus' : 'résolu'}`)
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
                <LineChart data={weekRows} aName="Créés" bName="Résolus" aNameOne="Créé" bNameOne="Résolu" yTitle="Nombre de tickets" xTitle="Semaine (date du lundi)" />
              )}
            </ChartCard>
          </section>
        </>
      )}
    </div>
  )
}
