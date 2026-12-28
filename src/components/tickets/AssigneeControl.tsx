import { ChevronDown, UserMinus, UserPlus, X } from 'lucide-react'
import type { MemberOption } from '../../types'
import { Avatar, Menu, buttonClass, cx, type MenuEntry } from '../ui'

/** Nom court affiché partout : « Prénom N. » (le nom complet reste au survol). */
export function shortName(full: string): string {
  const parts = full.trim().split(/\s+/).filter(Boolean)
  if (parts.length < 2 || full.includes('@')) return full
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`
}

/**
 * Assignation en un clic, identique partout (liste, backlog, Kanban, fiche, Mon travail) :
 *  - personne : bouton « M'assigner » ;
 *  - moi : mon avatar avec une croix « Me retirer » (visible au survol et au clavier) ;
 *  - quelqu'un d'autre : avatar et nom ;
 * la flèche ne sert qu'à choisir une autre personne.
 */
export function AssigneeControl({
  ticketNumber,
  assigneeId,
  assigneeName,
  meId,
  members,
  onAssign,
  disabled = false,
  showName = true,
  compact = false,
  className,
}: {
  ticketNumber: number
  assigneeId: string | null
  assigneeName: string | null
  meId: string | null
  members: MemberOption[]
  onAssign: (assigneeId: string | null) => void
  disabled?: boolean
  showName?: boolean
  /** « M'assigner » sans icône, là où la place est comptée (cartes, colonnes du backlog). */
  compact?: boolean
  className?: string
}) {
  const mine = !!meId && assigneeId === meId
  const items: MenuEntry[] = [
    ...(meId && !mine ? [{ label: 'M’assigner', icon: <UserPlus className="size-4" aria-hidden="true" />, onSelect: () => onAssign(meId) }] : []),
    ...(assigneeId ? [{ label: mine ? 'Me retirer' : 'Retirer l’assignation', icon: <UserMinus className="size-4" aria-hidden="true" />, onSelect: () => onAssign(null) }] : []),
    ...(members.length > 0 ? [{ separator: true } as MenuEntry] : []),
    ...members.map((m) => ({ label: m.full_name || m.email, checked: m.id === assigneeId, onSelect: () => onAssign(m.id) })),
  ]
  const arrow = (label: string) => (
    <Menu
      label={label}
      items={items}
      align="start"
      trigger={(props) => (
        <button {...props} type="button" disabled={disabled} aria-label={label} className="inline-flex size-8 items-center justify-center rounded-field text-muted hover:bg-page hover:text-ink disabled:opacity-60">
          <ChevronDown className="size-4" aria-hidden="true" />
        </button>
      )}
    />
  )

  if (!assigneeId) {
    return (
      <span className={cx('inline-flex items-center gap-1', className)}>
        {meId ? (
          <button type="button" disabled={disabled} onClick={() => onAssign(meId)} aria-label={`M’assigner le ticket n° ${ticketNumber}`} className={buttonClass('secondary', 'sm', 'min-h-8 whitespace-nowrap')}>
            {!compact && <UserPlus className="size-4" aria-hidden="true" />}
            M’assigner
          </button>
        ) : (
          <span className="text-sm text-muted">Non assigné</span>
        )}
        {items.length > 0 && arrow(`Assigner le ticket n° ${ticketNumber} à une autre personne`)}
      </span>
    )
  }

  const who = assigneeName ?? 'Membre du projet'
  return (
    <span className={cx('group/assign inline-flex items-center gap-1', className)}>
      <span className="relative inline-flex items-center gap-2" title={who}>
        <Avatar name={who} />
        {mine && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAssign(null)}
            aria-label={`Me retirer du ticket n° ${ticketNumber}`}
            title="Me retirer"
            className="absolute -top-1.5 -left-1.5 inline-flex size-4 items-center justify-center rounded-full bg-floating text-white opacity-100 shadow-card hover:bg-danger-fill focus-visible:opacity-100 sm:opacity-0 sm:group-hover/assign:opacity-100 sm:group-focus-within/assign:opacity-100"
          >
            <X className="size-3" aria-hidden="true" />
          </button>
        )}
        {showName && <span className="text-sm whitespace-nowrap text-ink">{shortName(who)}</span>}
      </span>
      {arrow(`Choisir une autre personne pour le ticket n° ${ticketNumber}`)}
    </span>
  )
}
