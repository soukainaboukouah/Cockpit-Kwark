import { ChevronDown } from 'lucide-react'
import { Avatar, Button, Input, Menu, cx } from '../ui'
import { isFiltering, type Filters } from '../../lib/projectView'
import { ISSUE_TYPE_OPTIONS } from '../../lib/issueTypes'
import { PRIORITY_OPTIONS } from '../../lib/tickets'
import type { MemberOption, Ticket } from '../../types'

interface PillOption {
  value: string
  label: string
}

/** Filtre en pastille : le bouton affiche le choix en cours, la pastille se colore quand un filtre est actif. */
export function FilterPill({ label, value, options, onChange }: { label: string; value: string; options: PillOption[]; onChange: (value: string) => void }) {
  const active = value !== 'all'
  const current = options.find((o) => o.value === value)?.label
  return (
    <Menu
      label={`Filtrer par ${label.toLowerCase()}`}
      align="start"
      items={[{ label: 'Tous', checked: !active, onSelect: () => onChange('all') }, ...options.map((o) => ({ label: o.label, checked: o.value === value, onSelect: () => onChange(o.value) }))]}
      trigger={(props) => (
        <button
          {...props}
          type="button"
          aria-label={active ? `${label} : ${current}. Modifier le filtre` : `Filtrer par ${label.toLowerCase()}`}
          className={cx(
            'inline-flex min-h-9 items-center gap-1.5 rounded-badge border px-3.5 text-sm font-semibold transition-colors',
            active ? 'border-action bg-periwinkle-soft text-navy' : 'border-line bg-white text-ink hover:bg-page',
          )}
        >
          <span className="max-w-56 truncate">{active ? `${label} : ${current ?? 'introuvable'}` : label}</span>
          <ChevronDown className="size-4 text-muted" aria-hidden="true" />
        </button>
      )}
    />
  )
}

/**
 * Barre d'outils commune au Kanban et au backlog : recherche, filtres en pastilles (assigné, priorité, type, Epic, origine)
 * et filtre rapide par avatar. Les filtres vivent dans l'adresse (retour depuis une fiche ticket = même vue).
 */
export function ProjectToolbar({
  filters,
  members,
  epics,
  onChange,
  onClear,
}: {
  filters: Filters
  members: MemberOption[]
  epics: Ticket[]
  onChange: (patch: Partial<Filters>) => void
  onClear: () => void
}) {
  const name = (m: MemberOption) => m.full_name || m.email
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2" role="group" aria-label="Recherche et filtres">
      <Input
        label="Rechercher un ticket"
        hideLabel
        type="search"
        placeholder="Rechercher un ticket"
        value={filters.query}
        onChange={(e) => onChange({ query: e.target.value })}
        className="w-full sm:w-56"
      />
      <div className="flex flex-wrap items-center gap-2">
        <FilterPill
          label="Assigné"
          value={filters.assignee}
          onChange={(v) => onChange({ assignee: v })}
          options={[{ value: 'none', label: 'Non assigné' }, ...members.map((m) => ({ value: m.id, label: name(m) }))]}
        />
        <FilterPill label="Priorité" value={filters.priority} onChange={(v) => onChange({ priority: v as Filters['priority'] })} options={PRIORITY_OPTIONS} />
        <FilterPill
          label="Type"
          value={filters.type}
          onChange={(v) => onChange({ type: v as Filters['type'] })}
          options={ISSUE_TYPE_OPTIONS.filter((o) => o.value !== 'epic')}
        />
        {epics.length > 0 && (
          <FilterPill
            label="Epic"
            value={filters.epic}
            onChange={(v) => onChange({ epic: v })}
            options={[...epics.map((e) => ({ value: e.id, label: e.title })), { value: 'none', label: 'Sans Epic' }]}
          />
        )}
        <FilterPill
          label="Origine"
          value={filters.origin}
          onChange={(v) => onChange({ origin: v as Filters['origin'] })}
          options={[
            { value: 'interne', label: 'Interne' },
            { value: 'helpdesk', label: 'Helpdesk' },
          ]}
        />
      </div>
      {members.length > 0 && (
        <div className="flex items-center -space-x-1.5" role="group" aria-label="Filtre rapide par personne">
          {members.slice(0, 8).map((m) => {
            const on = filters.assignee === m.id
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={on}
                onClick={() => onChange({ assignee: on ? 'all' : m.id })}
                className={cx('rounded-full ring-2 ring-offset-0', on ? 'z-10 ring-action' : 'ring-white hover:z-10 hover:ring-line')}
              >
                <span aria-hidden="true">
                  <Avatar name={name(m)} size={32} />
                </span>
                <span className="sr-only">Tickets de {name(m)}</span>
              </button>
            )
          })}
        </div>
      )}
      {isFiltering(filters) && (
        <Button variant="ghost" size="md" onClick={onClear}>
          Effacer les filtres
        </Button>
      )}
    </div>
  )
}
