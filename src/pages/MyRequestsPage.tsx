import { Inbox } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { DateText, Alert, Button, Card, EmptyState, Loader, PageHeader, StatusBadge } from '../components/ui'
import { useAuth } from '../auth/AuthProvider'
import { frenchError } from '../lib/errors'
import { supabase } from '../lib/supabase'
import { TICKET_COLUMNS } from '../lib/tickets'
import type { Ticket } from '../types'

/** « Mes demandes » : les tickets demandés par la personne connectée, en lecture seule. */
export function MyRequestsPage() {
  const { profile } = useAuth()
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!profile) return
    setError(null)
    const { data, error: loadError } = await supabase
      .from('tickets')
      .select(TICKET_COLUMNS)
      .eq('requester_id', profile.id)
      .order('created_at', { ascending: false })
    if (loadError) setError(frenchError(loadError, 'Impossible de charger vos demandes.'))
    else setTickets(data as unknown as Ticket[])
    setLoading(false)
  }, [profile])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div className="space-y-6">
      <PageHeader title="Mes demandes" description="Suivez l’avancement des demandes que vous avez envoyées." />
      {loading && <Loader label="Chargement de vos demandes…" />}
      {error && (
        <div className="space-y-3">
          <Alert tone="error">{error}</Alert>
          <Button variant="secondary" onClick={() => { setLoading(true); void load() }}>
            Réessayer
          </Button>
        </div>
      )}
      {!loading && !error && tickets.length === 0 && (
        <EmptyState icon={Inbox} title="Aucune demande pour l’instant" description="Les demandes que vous enverrez via le helpdesk apparaîtront ici." />
      )}
      {tickets.length > 0 && (
        <ul className="space-y-3">
          {tickets.map((t) => (
            <li key={t.id}>
              <Link to={`/mes-demandes/${t.ticket_number}`} className="block rounded-card focus-visible:outline-2 focus-visible:outline-offset-2">
                <Card className="transition-shadow hover:shadow-primary">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-muted">#{t.ticket_number}</p>
                      <p className="mt-0.5 font-semibold text-heading [overflow-wrap:anywhere]">{t.title}</p>
                      <p className="mt-1 text-xs text-muted">
                        Envoyée le <DateText value={t.created_at} />
                        {t.resolved_at && (
                          <>
                            {' · Résolue le '}
                            <DateText value={t.resolved_at} />
                          </>
                        )}
                      </p>
                    </div>
                    <StatusBadge status={t.status} />
                  </div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
