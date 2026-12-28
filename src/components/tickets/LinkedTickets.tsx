import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Card, Select, StatusBadge, cx, useToast } from '../ui'
import { RELATIONS, addLink, readLink, removeLink, restoreLink } from '../../lib/ticketLinks'
import type { Ticket, TicketLink } from '../../types'
import { TicketPickerModal } from './TicketPickerModal'

/** Tickets liés : bloque, doublon, lié à, cause. L'autre ticket affiche la relation inverse tout seul. */
export function LinkedTickets({
  ticket,
  links,
  canEdit,
  projectName,
  linkTo,
  onChanged,
}: {
  ticket: Ticket
  links: TicketLink[]
  canEdit: boolean
  projectName: (id: string) => string | null
  linkTo: (t: Ticket) => { to: string; state?: unknown }
  onChanged: () => void
}) {
  const toast = useToast()
  const [adding, setAdding] = useState(false)
  const [relation, setRelation] = useState('bloque')
  const rows = links
    .map((link) => ({ link, ...readLink(link, ticket.id) }))
    .sort((a, b) => Number(b.blocking) - Number(a.blocking) || a.label.localeCompare(b.label, 'fr') || a.other.ticket_number - b.other.ticket_number)

  const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : 'L’action a échoué. Réessayez.')
  const remove = async (link: TicketLink, other: Ticket) => {
    try {
      await removeLink(link.id)
    } catch (e) {
      return fail(e)
    }
    onChanged()
    toast.success(`Lien avec le ticket n° ${other.ticket_number} supprimé.`, {
      action: { label: 'Annuler', onClick: () => void restoreLink(link).then(onChanged).catch(fail) },
    })
  }

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="tickets-lies" className="text-lg">
          Tickets liés{rows.length > 0 && ` · ${rows.length}`}
        </h2>
        {canEdit && (
          <Button variant="secondary" onClick={() => setAdding(true)}>
            <Plus className="size-4" aria-hidden="true" />
            Lier un ticket
          </Button>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-muted">Aucun ticket lié.</p>
      ) : (
        <ul aria-labelledby="tickets-lies" className="mt-3 space-y-1.5">
          {rows.map(({ link, label, other, blocking }) => {
            const to = linkTo(other)
            const project = other.project_id !== ticket.project_id ? projectName(other.project_id) : null
            return (
              <li key={link.id} className={cx('flex flex-wrap items-center gap-x-3 gap-y-1 rounded-button border px-3 py-1.5', blocking ? 'border-warning bg-warning-soft/60' : 'border-transparent bg-page')}>
                <span className={cx('w-28 shrink-0 text-xs font-bold', blocking ? 'text-warning-ink' : 'text-muted')}>{label}</span>
                <Link to={to.to} state={to.state} className="min-w-0 flex-1 basis-48 text-sm font-medium text-heading [overflow-wrap:anywhere] hover:underline">
                  #{other.ticket_number} · {other.title}
                  {project && <span className="text-xs font-normal text-muted"> ({project})</span>}
                </Link>
                <StatusBadge status={other.status} />
                {canEdit && (
                  <button type="button" onClick={() => void remove(link, other)} aria-label={`Supprimer le lien avec le ticket n° ${other.ticket_number} (${label})`} className="inline-flex size-8 items-center justify-center rounded-field text-muted hover:bg-surface hover:text-ink">
                    <X className="size-4" aria-hidden="true" />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted">Le lien inverse (« est bloqué par », « est causé par »…) s’affiche tout seul sur l’autre ticket.</p>
      {adding && (
        <TicketPickerModal
          title={`Lier un ticket au n° ${ticket.ticket_number}`}
          excludeIds={[ticket.id]}
          projectName={projectName}
          before={<Select label={`Le ticket n° ${ticket.ticket_number}…`} value={relation} onChange={setRelation} options={RELATIONS.map((r) => ({ value: r.value, label: r.label }))} />}
          onPick={async (other) => {
            const r = RELATIONS.find((x) => x.value === relation)!
            await addLink(ticket.id, other.id, r)
            onChanged()
            toast.success(`Lien ajouté : « ${r.label} » le ticket n° ${other.ticket_number}.`)
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </Card>
  )
}
