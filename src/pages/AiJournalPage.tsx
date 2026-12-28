import { Bot } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { DateText, Alert, Badge, Button, Card, EmptyState, Loader, PageHeader } from '../components/ui'
import { frenchError } from '../lib/errors'
import { plural } from '../lib/format'
import { supabase } from '../lib/supabase'

interface LogRow {
  id: string
  ticket_id: string | null
  model: string
  prompt_version: string
  status: 'ok' | 'echec'
  duration_ms: number | null
  input_tokens: number | null
  output_tokens: number | null
  estimated_cost: number | string | null
  error: string | null
  created_at: string
  ticket: { ticket_number: number } | null
}

const COLUMNS = 'id, ticket_id, model, prompt_version, status, duration_ms, input_tokens, output_tokens, estimated_cost, error, created_at, ticket:tickets(ticket_number)'
const usd = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD', minimumFractionDigits: 4, maximumFractionDigits: 4 })
const num = new Intl.NumberFormat('fr-FR')
const seconds = (ms: number | null) => (ms == null ? '—' : `${(ms / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s`)

/** Journal de l'IA (super admins) : une ligne par analyse, avec durée, jetons et coût estimé. */
export function AiJournalPage() {
  const [rows, setRows] = useState<LogRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    const { data, error: err } = await supabase.from('agent_logs').select(COLUMNS).order('created_at', { ascending: false }).limit(500)
    if (err) setError(frenchError(err, 'Impossible de charger le journal de l’IA.'))
    else setRows(data as unknown as LogRow[])
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // Total du mois en cours (heure locale du navigateur).
  const month = useMemo(() => {
    const now = new Date()
    const inMonth = rows.filter((r) => {
      const d = new Date(r.created_at)
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()
    })
    return {
      count: inMonth.length,
      failed: inMonth.filter((r) => r.status === 'echec').length,
      cost: inMonth.reduce((sum, r) => sum + Number(r.estimated_cost ?? 0), 0),
      tokens: inMonth.reduce((sum, r) => sum + (r.input_tokens ?? 0) + (r.output_tokens ?? 0), 0),
      label: new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(now),
    }
  }, [rows])

  return (
    <div className="space-y-6">
      <PageHeader title="Journal de l’IA" description="Chaque analyse automatique des demandes du helpdesk, avec sa durée et son coût estimé." />

      {loading && <Loader label="Chargement du journal…" />}
      {error && (
        <div className="space-y-3">
          <Alert tone="error">{error}</Alert>
          <Button variant="secondary" onClick={() => { setLoading(true); void load() }}>
            Réessayer
          </Button>
        </div>
      )}

      {!loading && !error && (
        <>
          <Card>
            <h2 className="text-lg">Total de {month.label}</h2>
            <dl className="mt-3 grid gap-4 sm:grid-cols-4">
              <div>
                <dt className="text-sm text-muted">Coût estimé</dt>
                <dd className="text-2xl font-bold text-heading">{usd.format(month.cost)}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Analyses</dt>
                <dd className="text-2xl font-bold text-heading">{num.format(month.count)}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Échecs</dt>
                <dd className="text-2xl font-bold text-heading">{num.format(month.failed)}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Jetons utilisés</dt>
                <dd className="text-2xl font-bold text-heading">{num.format(month.tokens)}</dd>
              </div>
            </dl>
            <p className="mt-3 text-xs text-muted">
              Le coût est une estimation calculée à partir du nombre de jetons et du tarif public du modèle ; la facture réelle d’Anthropic fait foi.
            </p>
          </Card>

          {rows.length === 0 ? (
            <EmptyState icon={Bot} title="Aucune analyse pour l’instant" description="Les analyses apparaîtront ici dès qu’une demande arrivera par le helpdesk." />
          ) : (
            <Card padding="none" className="overflow-x-auto">
              <table className="w-full min-w-[46rem] text-left text-sm">
                <caption className="sr-only">Analyses de l’IA, de la plus récente à la plus ancienne ({plural(rows.length, 'ligne')})</caption>
                <thead className="border-b border-line text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">Date</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Ticket</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Résultat</th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">Durée</th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">Jetons (entrée / sortie)</th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">Coût estimé</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 whitespace-nowrap"><DateText value={r.created_at} withTime /></td>
                      <td className="px-4 py-3">
                        {r.ticket ? (
                          <Link to={`/tickets/${r.ticket.ticket_number}`} className="font-semibold text-periwinkle-pressed hover:underline">
                            #{r.ticket.ticket_number}
                          </Link>
                        ) : (
                          <span className="text-muted">supprimé</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {r.status === 'ok' ? <Badge tone="success">Réussie</Badge> : <Badge tone="danger">Échec</Badge>}
                        {r.error && <p className="mt-1 max-w-xs break-words text-xs text-muted">{r.error}</p>}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">{seconds(r.duration_ms)}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {num.format(r.input_tokens ?? 0)} / {num.format(r.output_tokens ?? 0)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">{usd.format(Number(r.estimated_cost ?? 0))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
          {rows.length >= 500 && <Alert tone="warning">Seules les 500 analyses les plus récentes sont affichées.</Alert>}
        </>
      )}
    </div>
  )
}
