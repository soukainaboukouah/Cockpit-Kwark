import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core'
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, CornerDownRight, ExternalLink, GripVertical, Link2, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button, DatePicker, DateText, IssueTypeBadge, Menu, PRIORITY_CONFIG, PointsBadge, PriorityBadge, STATUS_CONFIG, cx, useToast } from '../ui'
import { moveItem, type Patch } from '../../lib/projectView'
import { backlogBlocks, pointsOf, sprintStats, type BacklogBlock, type SprintStats } from '../../lib/sprints'
import { POINTS_CHIPS, pointsFromValue, pointsToValue, type ChildProgress } from '../../lib/issueTypes'
import { PRIORITY_OPTIONS, STATUS_OPTIONS } from '../../lib/tickets'
import { rowLinkProps, type TicketNavState } from '../../lib/ticketContext'
import { formatTotal } from '../../lib/timesheet'
import { formatDay, plural } from '../../lib/format'
import type { MemberOption, Sprint, Ticket, TicketPriority } from '../../types'
import { AiBadge } from './AiBadge'
import { AssigneeControl } from './AssigneeControl'
import { EpicTag, SubtaskCount } from './ParentTags'
import { InlineCreate } from './InlineCreate'
import { SourceBadge } from './SourceBadge'
import { ActiveSprintBadge } from './SprintSummary'
import { StatusMenu } from './StatusMenu'

/*
 * Colonnes (écran large seulement : dessous, chaque ligne s'empile). La largeur testée est celle du CONTENEUR,
 * pas de l'écran, car le menu latéral réduit la place disponible.
 */
const COLS =
  '@min-[1060px]:grid @min-[1060px]:grid-cols-[1.25rem_1.25rem_3.5rem_minmax(9rem,1fr)_3rem_6rem_7rem_8.5rem_5rem_5.5rem_3.75rem_2.25rem] @min-[1060px]:items-center'

const isoToday = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Clavier : une flèche haut / bas déplace la ligne saisie d'une ligne.
const rowKeyboard: KeyboardCoordinateGetter = (event, { currentCoordinates, context: { collisionRect } }) => {
  const step = collisionRect ? collisionRect.height : 56
  if (event.code === 'ArrowDown') {
    event.preventDefault()
    return { ...currentCoordinates, y: currentCoordinates.y + step }
  }
  if (event.code === 'ArrowUp') {
    event.preventDefault()
    return { ...currentCoordinates, y: currentCoordinates.y - step }
  }
  return undefined
}

interface RowProps {
  ticket: Ticket
  assigneeName: (id: string | null) => string | null
  open: { to: string; state: TicketNavState }
  meId: string | null
  members: MemberOption[]
  spent: number
  parent: Ticket | null
  subtasks: ChildProgress | null
  selected: boolean
  onSelect: (checked: boolean) => void
  onPatch: (ids: string[], patch: Patch, message: string) => void
  onAssign: (ticket: Ticket, assigneeId: string | null) => void
  readOnly: boolean
  /** Peut être glissé vers une autre place ou un autre bloc. */
  sortable: boolean
  onMove?: (direction: -1 | 1) => void
  /** Blocs où l'envoyer depuis le menu « ⋯ » (vide = backlog). */
  destinations: { id: string | null; name: string }[]
  isFirst: boolean
  isLast: boolean
  projectId: string
}

function TimeCell({ spent, estimate }: { spent: number; estimate: number | null }) {
  if (!estimate && spent === 0) return <span className="text-muted">—</span>
  if (!estimate) return <span title="Aucun temps prévu">{formatTotal(spent)}</span>
  const over = spent > estimate
  return (
    <span title={over ? `Dépassé de ${formatTotal(spent - estimate)}` : undefined} className={cx('tabular-nums', over && 'font-semibold text-danger-ink')}>
      {formatTotal(spent)} / {formatTotal(estimate)}
      {over && <span className="sr-only"> (dépassé)</span>}
    </span>
  )
}

function TicketRow(p: RowProps) {
  const { ticket: t } = p
  const navigate = useNavigate()
  const toast = useToast()
  const canDrag = p.sortable && !p.readOnly
  const drag = useDraggable({ id: t.id, disabled: !canDrag })
  const drop = useDroppable({ id: t.id, disabled: !canDrag })
  const overdue = !!t.due_date && t.status !== 'fait' && t.due_date < isoToday()
  const who = p.assigneeName(t.assignee_id)
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/projets/${p.projectId}/tickets/${t.ticket_number}`)
      toast.success('Lien copié.')
    } catch {
      toast.error('Impossible de copier le lien.')
    }
  }
  return (
    <div
      ref={(el) => {
        drag.setNodeRef(el)
        drop.setNodeRef(el)
      }}
      role="row"
      {...rowLinkProps(navigate, p.open.to, p.open.state)}
      className={cx(
        'cursor-pointer gap-x-3 gap-y-2 border-t border-line px-4 py-2.5 hover:bg-page',
        'flex flex-wrap items-center',
        COLS,
        p.selected && 'bg-periwinkle-soft/50',
        drag.isDragging && 'opacity-40',
        drop.isOver && !drag.isDragging && 'shadow-[inset_0_2px_0_0_var(--color-action)]',
      )}
    >
      <div role="cell" className="flex items-center gap-x-3 @min-[1060px]:col-span-3">
        <span className="flex w-5 items-center">
          <input
            type="checkbox"
            checked={p.selected}
            onChange={(e) => p.onSelect(e.target.checked)}
            aria-label={`Sélectionner le ticket n° ${t.ticket_number}`}
            className="size-4 cursor-pointer accent-action"
          />
        </span>
        <span className="flex w-5 items-center justify-center">
          {canDrag && (
            <button
              type="button"
              ref={drag.setActivatorNodeRef}
              {...drag.attributes}
              {...drag.listeners}
              aria-label={`Déplacer le ticket n° ${t.ticket_number}`}
              className="cursor-grab touch-none rounded text-muted hover:text-ink active:cursor-grabbing"
            >
              <GripVertical className="size-4" aria-hidden="true" />
            </button>
          )}
        </span>
        <span className="text-sm font-semibold text-muted tabular-nums">#{t.ticket_number}</span>
      </div>
      <div role="cell" className="min-w-0 basis-full @min-[1060px]:basis-auto">
        <Link to={p.open.to} state={p.open.state} className="font-semibold text-heading [overflow-wrap:anywhere] hover:underline">
          {t.title}
        </Link>
        <span className="mt-1 flex flex-wrap items-center gap-1.5 empty:hidden">
          <IssueTypeBadge type={t.issue_type} />
          <EpicTag parent={p.parent} />
          <SubtaskCount progress={p.subtasks} />
          <SourceBadge source={t.source} />
          <AiBadge status={t.ai_status} />
        </span>
      </div>
      <div role="cell">
        <Menu
          label={`Story points du ticket n° ${t.ticket_number}`}
          align="start"
          items={POINTS_CHIPS.map((o) => ({
            label: o.value === '?' ? '? (à estimer)' : o.label,
            checked: o.value === pointsToValue(t.story_points),
            onSelect: () => o.value !== pointsToValue(t.story_points) && p.onPatch([t.id], { story_points: pointsFromValue(o.value) }, `Ticket n° ${t.ticket_number} : ${o.value === '?' ? 'à estimer' : o.ariaLabel}.`),
          }))}
          trigger={(props) => (
            <button {...props} type="button" disabled={p.readOnly} aria-label={`Story points du ticket n° ${t.ticket_number} : ${t.story_points ?? 'à estimer'}. Modifier`} className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-badge hover:bg-surface">
              <PointsBadge points={t.story_points} />
            </button>
          )}
        />
      </div>
      <div role="cell">
        <Menu
          label={`Priorité du ticket n° ${t.ticket_number}`}
          align="start"
          items={PRIORITY_OPTIONS.map((o) => ({
            label: o.label,
            checked: o.value === t.priority,
            onSelect: () => o.value !== t.priority && p.onPatch([t.id], { priority: o.value as TicketPriority }, `Ticket n° ${t.ticket_number} : priorité « ${o.label} ».`),
          }))}
          trigger={(props) => (
            <button {...props} type="button" disabled={p.readOnly} aria-label={`Priorité du ticket n° ${t.ticket_number} : ${PRIORITY_CONFIG[t.priority].label}. Modifier`} className="inline-flex min-h-8 items-center gap-0.5 rounded-badge hover:bg-surface disabled:opacity-100">
              <PriorityBadge priority={t.priority} />
              {!p.readOnly && <ChevronDown className="size-3.5 text-muted" aria-hidden="true" />}
            </button>
          )}
        />
      </div>
      <div role="cell">
        <StatusMenu ticket={t} readOnly={p.readOnly} onChange={(status) => p.onPatch([t.id], { status }, `Ticket n° ${t.ticket_number} : « ${STATUS_CONFIG[status].label} ».`)} />
      </div>
      <div role="cell">
        <AssigneeControl
          compact
          ticketNumber={t.ticket_number}
          assigneeId={t.assignee_id}
          assigneeName={who}
          meId={p.meId}
          members={p.members}
          onAssign={(id) => p.onAssign(t, id)}
          disabled={p.readOnly}
        />
      </div>
      <div role="cell" className={cx('text-sm', overdue && 'font-semibold text-danger-ink')}>
        <DatePicker
          compact
          clearable
          label={`Échéance du ticket n° ${t.ticket_number}${overdue ? ' (dépassée)' : ''}`}
          hideLabel
          placeholder="—"
          value={t.due_date ?? ''}
          disabled={p.readOnly}
          onChange={(v) => v !== (t.due_date ?? '') && p.onPatch([t.id], { due_date: v || null }, v ? `Ticket n° ${t.ticket_number} : échéance modifiée.` : `Ticket n° ${t.ticket_number} : échéance retirée.`)}
        />
      </div>
      <div role="cell" className="text-sm">
        <TimeCell spent={p.spent} estimate={t.estimate_minutes} />
      </div>
      <div role="cell" className="text-xs text-muted">
        <DateText value={t.updated_at} withTime={false} />
      </div>
      <div role="cell" className="ml-auto @min-[1060px]:ml-0">
        <Menu
          label={`Actions du ticket n° ${t.ticket_number}`}
          items={[
            { label: 'Ouvrir', icon: <ExternalLink className="size-4" aria-hidden="true" />, onSelect: () => navigate(p.open.to, { state: p.open.state }) },
            { label: 'Copier le lien', icon: <Link2 className="size-4" aria-hidden="true" />, onSelect: () => void copyLink() },
            ...(p.readOnly ? [] : p.destinations).map((d) => ({
              label: `Déplacer vers ${d.name}`,
              icon: <CornerDownRight className="size-4" aria-hidden="true" />,
              onSelect: () => p.onPatch([t.id], { sprint_id: d.id }, `Ticket n° ${t.ticket_number} : ${d.id ? `dans « ${d.name} »` : 'de retour dans le backlog'}.`),
            })),
            ...(canDrag && p.onMove
              ? [
                  { label: 'Monter dans la liste', icon: <ArrowUp className="size-4" aria-hidden="true" />, disabled: p.isFirst, onSelect: () => p.onMove?.(-1) },
                  { label: 'Descendre dans la liste', icon: <ArrowDown className="size-4" aria-hidden="true" />, disabled: p.isLast, onSelect: () => p.onMove?.(1) },
                ]
              : []),
          ]}
        />
      </div>
    </div>
  )
}

/** Points par étape (à faire / en cours et bloqué / fait), à droite du nom d'un sprint. */
function StagePoints({ stats }: { stats: SprintStats }) {
  const chips = [
    { n: stats.todoPoints, label: 'à faire', tone: 'bg-neutral-soft text-muted' },
    { n: stats.doingPoints + stats.blockedPoints, label: 'en cours ou bloqués', tone: 'bg-periwinkle-soft text-periwinkle-pressed' },
    { n: stats.donePoints, label: 'faits', tone: 'bg-success-soft text-success-ink' },
  ]
  return (
    <span className="relative flex items-center gap-1.5">
      {chips.map((c) => (
        <span key={c.label} title={`${plural(c.n, 'point')} ${c.label}`} className={cx('inline-flex h-6 min-w-6 items-center justify-center rounded-md px-1.5 text-xs font-bold tabular-nums', c.tone)}>
          <span aria-hidden="true">{c.n}</span>
          <span className="sr-only">
            {plural(c.n, 'point')} {c.label},{' '}
          </span>
        </span>
      ))}
    </span>
  )
}

/** Zone où déposer un ticket sans viser une ligne : l'en-tête d'un bloc (en haut) ou son pied (à la fin). */
function DropZone({ id, disabled, className, children }: { id: string; disabled: boolean; className?: string; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled })
  return (
    <div ref={setNodeRef} role="row" className={cx(className, isOver && 'bg-periwinkle-soft shadow-[inset_0_0_0_2px_var(--color-action)]')}>
      {children}
    </div>
  )
}

export interface SprintActions {
  onStart: (sprint: Sprint) => void
  onComplete: (sprint: Sprint) => void
  onEdit: (sprint: Sprint) => void
  onDelete: (sprint: Sprint) => void
  onCreate: () => void
  creating: boolean
}

/**
 * Backlog façon Jira : un bloc par sprint ouvert (en cours, puis planifiés), le backlog, et les tickets terminés (repliés).
 * Les tickets se glissent d'un bloc à l'autre et changent d'ordre dans leur bloc (au clavier aussi, ou avec le menu « ⋯ ») ;
 * points, priorité, statut, assigné et échéance se modifient sur place ; les cases à cocher ouvrent les actions groupées.
 */
export function BacklogTable({
  tickets,
  allTickets,
  sprints,
  sprintActions,
  assigneeName,
  open,
  meId,
  members,
  spent,
  parentOf,
  subtasksOf,
  childrenOf,
  onPatch,
  onAssign,
  onPlace,
  onCreate,
  readOnly,
  filtering,
  projectName,
  projectId,
}: {
  /** Tickets affichés (après filtres). */
  tickets: Ticket[]
  /** Tous les tickets du projet : les chiffres d'un sprint ne dépendent jamais des filtres. */
  allTickets: Ticket[]
  sprints: Sprint[]
  sprintActions: SprintActions
  assigneeName: (id: string | null) => string | null
  open: (ticket: Ticket) => { to: string; state: TicketNavState }
  meId: string | null
  members: MemberOption[]
  spent: Map<string, number>
  parentOf: (t: Ticket) => Ticket | null
  subtasksOf: (t: Ticket) => ChildProgress | null
  childrenOf: (id: string) => Ticket[]
  onPatch: (ids: string[], patch: Patch, message: string) => void
  onAssign: (ticket: Ticket, assigneeId: string | null) => void
  /** Range un ticket : son sprint (vide = backlog) et, si l'ordre est modifiable, l'ordre complet de son bloc. */
  onPlace: (ticket: Ticket, sprintId: string | null, orderedIds: string[] | null) => void
  onCreate: (title: string) => Promise<void>
  readOnly: boolean
  filtering: boolean
  projectName: string
  projectId: string
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set(['termines']))
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [activeId, setActiveId] = useState<string | null>(null)

  const blocks = useMemo(() => backlogBlocks(tickets, sprints), [tickets, sprints])
  const openSprints = blocks.flatMap((b) => (b.sprint ? [b.sprint] : []))
  const activeSprint = openSprints.find((s) => s.status === 'actif')
  const reorderOn = !filtering && !readOnly

  // Un ticket qui disparaît (supprimé, filtré, autre statut) quitte la sélection.
  useEffect(() => {
    const ids = new Set(tickets.map((t) => t.id))
    setSelected((prev) => {
      const next = new Set([...prev].filter((id) => ids.has(id)))
      return next.size === prev.size ? prev : next
    })
  }, [tickets])

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: rowKeyboard }),
  )
  const blockName = (b: BacklogBlock | undefined) => (b?.sprint ? b.sprint.name : b?.key === 'termines' ? 'Terminés' : 'Backlog')
  /** Où mène une zone de dépôt : une ligne (place exacte), l'en-tête d'un bloc (en haut) ou son pied (à la fin). */
  const locate = (overId: string): { block: BacklogBlock; index: number } | null => {
    const zone = /^(debut|fin):(.+)$/.exec(overId)
    if (zone) {
      const block = blocks.find((b) => b.key === zone[2])
      return block ? { block, index: zone[1] === 'debut' ? 0 : block.list.length } : null
    }
    for (const block of blocks) {
      const index = block.list.findIndex((t) => t.id === overId)
      if (index !== -1) return { block, index }
    }
    return null
  }
  const label = (id: string | number) => {
    const t = tickets.find((x) => x.id === id)
    return t ? `ticket ${t.ticket_number}` : 'ticket'
  }
  const place = (id: string | number) => {
    const to = locate(String(id))
    if (!to) return 'cette place'
    const t = to.block.list[to.index]
    return t && !String(id).includes(':') ? `la place du ticket ${t.ticket_number}, bloc ${blockName(to.block)}` : `le bloc ${blockName(to.block)}`
  }
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Vous avez saisi le ${label(active.id)}.`,
    onDragOver: ({ active, over }) => (over ? `Le ${label(active.id)} est sur ${place(over.id)}.` : undefined),
    onDragEnd: ({ active, over }) => (over && over.id !== active.id ? `Le ${label(active.id)} a été déposé sur ${place(over.id)}.` : `Le ${label(active.id)} a été reposé à sa place.`),
    onDragCancel: ({ active }) => `Déplacement du ${label(active.id)} annulé.`,
  }
  const handleEnd = (e: DragEndEvent) => {
    setActiveId(null)
    if (!e.over || e.over.id === e.active.id) return
    const ticket = tickets.find((t) => t.id === e.active.id)
    const from = locate(String(e.active.id))
    const to = locate(String(e.over.id))
    if (!ticket || !from || !to || to.block.key === 'termines') return
    const ids = to.block.list.map((t) => t.id)
    if (from.block.key === to.block.key) {
      if (reorderOn) onPlace(ticket, ticket.sprint_id, moveItem(ids, from.index, Math.min(to.index, ids.length - 1)))
      return
    }
    ids.splice(to.index, 0, ticket.id)
    onPlace(ticket, to.block.sprint?.id ?? null, reorderOn ? ids : null)
  }
  const move = (block: BacklogBlock, index: number, direction: -1 | 1) => {
    const to = index + direction
    if (to < 0 || to >= block.list.length) return
    onPlace(block.list[index], block.list[index].sprint_id, moveItem(block.list.map((t) => t.id), index, to))
  }

  const toggle = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  const allIds = tickets.map((t) => t.id)
  const allSelected = allIds.length > 0 && allIds.every((id) => selected.has(id))
  const selectedList = tickets.filter((t) => selected.has(t.id))
  // Une sous-tâche suit toujours son parent : elle ne se range pas seule dans un sprint.
  const movable = selectedList.filter((t) => t.issue_type !== 'sous_tache')
  const bulk = (patch: Patch, message: string, list = selectedList) => {
    onPatch(list.map((t) => t.id), patch, `${plural(list.length, 'ticket')} : ${message}`)
    setSelected(new Set())
  }
  const activeTicket = activeId ? tickets.find((t) => t.id === activeId) : undefined

  return (
    <div>
      {selectedList.length > 0 && (
        <div role="region" aria-label="Actions groupées" className="mb-3 flex flex-wrap items-center gap-2 rounded-button border border-action bg-periwinkle-soft px-4 py-2">
          <span className="mr-2 text-sm font-semibold text-heading" aria-live="polite">
            {plural(selectedList.length, 'ticket sélectionné', 'tickets sélectionnés')}
          </span>
          {openSprints.length > 0 && movable.length > 0 && (
            <BulkMenu
              label="Déplacer vers"
              items={[
                ...openSprints.map((s) => ({ label: s.name, onSelect: () => bulk({ sprint_id: s.id }, `dans « ${s.name} ».`, movable) })),
                { label: 'Backlog', onSelect: () => bulk({ sprint_id: null }, 'de retour dans le backlog.', movable) },
              ]}
            />
          )}
          <BulkMenu label="Statut" items={STATUS_OPTIONS.map((o) => ({ label: o.label, onSelect: () => bulk({ status: o.value }, `« ${o.label} ».`) }))} />
          <BulkMenu label="Priorité" items={PRIORITY_OPTIONS.map((o) => ({ label: o.label, onSelect: () => bulk({ priority: o.value as TicketPriority }, `priorité « ${o.label} ».`) }))} />
          <BulkMenu
            label="Assigner à"
            items={[
              ...(meId ? [{ label: 'Moi', onSelect: () => bulk({ assignee_id: meId }, 'assigné à vous.') }] : []),
              ...members.filter((m) => m.id !== meId).map((m) => ({ label: m.full_name || m.email, onSelect: () => bulk({ assignee_id: m.id }, `assigné à ${m.full_name || m.email}.`) })),
              { label: 'Retirer l’assignation', onSelect: () => bulk({ assignee_id: null }, 'assignation retirée.') },
            ]}
          />
          <Button variant="ghost" size="md" onClick={() => setSelected(new Set())}>
            Tout désélectionner
          </Button>
        </div>
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable: 'Pour déplacer ce ticket : Espace pour saisir la ligne, flèches haut et bas pour changer de place ou de bloc, Espace pour la déposer, Échap pour annuler. Le menu « ⋯ » propose les mêmes déplacements.',
          },
        }}
        onDragStart={(e: DragStartEvent) => setActiveId(String(e.active.id))}
        onDragEnd={handleEnd}
        onDragCancel={() => setActiveId(null)}
      >
        <div role="table" aria-label={`Tickets du projet ${projectName}`} className="@container space-y-4">
          <div role="rowgroup" className="hidden @min-[1060px]:block">
            <div role="row" className={cx('gap-x-3 border border-transparent px-4 text-xs font-semibold text-muted', COLS)}>
              <div role="columnheader" className="col-span-2">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={(e) => setSelected(e.target.checked ? new Set(allIds) : new Set())}
                  aria-label="Sélectionner tous les tickets affichés"
                  className="size-4 cursor-pointer accent-action"
                />
              </div>
              <div role="columnheader">Clé</div>
              <div role="columnheader">Titre</div>
              <div role="columnheader">Points</div>
              <div role="columnheader">Priorité</div>
              <div role="columnheader">Statut</div>
              <div role="columnheader">Assigné</div>
              <div role="columnheader">Échéance</div>
              <div role="columnheader">Temps passé / prévu</div>
              <div role="columnheader">Mis à jour</div>
              <div role="columnheader"><span className="sr-only">Actions</span></div>
            </div>
          </div>
          {blocks.map((block) => {
            const { key, sprint, list } = block
            const isCollapsed = collapsed.has(key)
            const done = key === 'termines'
            const whole = sprint ? allTickets.filter((t) => t.sprint_id === sprint.id) : list
            const stats = sprintStats(whole, childrenOf)
            const name = blockName(block)
            const canDrop = !readOnly && !done
            const waiting = sprint?.status === 'planifie' && activeSprint
            return (
              <div role="rowgroup" key={key} aria-label={name} className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
                <DropZone id={`debut:${key}`} disabled={!canDrop} className="bg-page/60">
                  <div role="cell" className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2">
                    <button type="button" onClick={() => toggle(key)} aria-expanded={!isCollapsed} className="flex min-h-8 min-w-0 flex-1 basis-64 flex-wrap items-center gap-x-2 rounded-field text-left text-sm font-semibold text-heading">
                      {isCollapsed ? <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" /> : <ChevronDown className="size-4 shrink-0 text-muted" aria-hidden="true" />}
                      <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
                      <span className="font-normal text-muted">
                        {sprint?.status === 'actif' && sprint.start_date && sprint.end_date && `${formatDay(sprint.start_date)} → ${formatDay(sprint.end_date)} · `}
                        {sprint?.status === 'planifie' && 'dates fixées au démarrage · '}
                        {plural(stats.tickets, 'ticket')}
                        {sprint?.status === 'planifie' && ` · ${plural(stats.points, 'point')}`}
                        {!done && stats.unestimated > 0 && ` · ${plural(stats.unestimated, 'non estimé', 'non estimés')}`}
                      </span>
                      {sprint?.status === 'actif' && <ActiveSprintBadge />}
                    </button>
                    {sprint?.status === 'actif' && <StagePoints stats={stats} />}
                    {!readOnly && sprint?.status === 'actif' && (
                      <Button variant="secondary" size="md" onClick={() => sprintActions.onComplete(sprint)}>
                        Terminer le sprint
                      </Button>
                    )}
                    {!readOnly && sprint?.status === 'planifie' && !waiting && (
                      <Button size="md" disabled={stats.tickets === 0} title={stats.tickets === 0 ? 'Ajoutez d’abord au moins un ticket' : undefined} onClick={() => sprintActions.onStart(sprint)}>
                        Démarrer le sprint
                      </Button>
                    )}
                    {waiting && <span className="text-xs text-muted">À démarrer après « {activeSprint.name} »</span>}
                    {!readOnly && sprint && (
                      <Menu
                        label={`Actions du sprint « ${sprint.name} »`}
                        items={[
                          { label: 'Modifier le sprint', icon: <Pencil className="size-4" aria-hidden="true" />, onSelect: () => sprintActions.onEdit(sprint) },
                          ...(sprint.status === 'planifie' ? [{ label: 'Supprimer le sprint…', icon: <Trash2 className="size-4" aria-hidden="true" />, danger: true, onSelect: () => sprintActions.onDelete(sprint) }] : []),
                        ]}
                      />
                    )}
                    {!readOnly && key === 'backlog' && (
                      <Button variant="secondary" size="md" loading={sprintActions.creating} onClick={sprintActions.onCreate}>
                        <Plus className="size-4" aria-hidden="true" />
                        Créer un sprint
                      </Button>
                    )}
                  </div>
                </DropZone>
                {!isCollapsed &&
                  list.map((t, i) => (
                    <TicketRow
                      key={t.id}
                      ticket={t}
                      assigneeName={assigneeName}
                      open={open(t)}
                      meId={meId}
                      members={members}
                      spent={spent.get(t.id) ?? 0}
                      parent={parentOf(t)}
                      subtasks={subtasksOf(t)}
                      selected={selected.has(t.id)}
                      onSelect={(checked) =>
                        setSelected((prev) => {
                          const next = new Set(prev)
                          if (checked) next.add(t.id)
                          else next.delete(t.id)
                          return next
                        })
                      }
                      onPatch={onPatch}
                      onAssign={onAssign}
                      readOnly={readOnly}
                      sortable={canDrop && t.issue_type !== 'sous_tache'}
                      onMove={reorderOn && !done && t.issue_type !== 'sous_tache' ? (d) => move(block, i, d) : undefined}
                      destinations={
                        done || t.issue_type === 'sous_tache'
                          ? []
                          : [...openSprints.map((s) => ({ id: s.id as string | null, name: s.name })), { id: null, name: 'Backlog' }].filter((d) => d.id !== (sprint?.id ?? null))
                      }
                      isFirst={i === 0}
                      isLast={i === list.length - 1}
                      projectId={projectId}
                    />
                  ))}
                {!isCollapsed && (
                  <DropZone id={`fin:${key}`} disabled={!canDrop} className="border-t border-line px-4 py-2">
                    <div role="cell" className="text-sm text-muted">
                      {list.length === 0 && (
                        <p className="py-1">
                          {filtering ? 'Aucun ticket ne correspond aux filtres.' : sprint ? 'Aucun ticket : glissez-en depuis le backlog, ou utilisez leur menu « ⋯ ».' : 'Aucun ticket.'}
                        </p>
                      )}
                      {list.length > 0 && key !== 'backlog' && (
                        <p className="text-xs">
                          {plural(list.length, 'ticket')} · {plural(pointsOf(list), 'point')}
                        </p>
                      )}
                      {key === 'backlog' && !readOnly && <InlineCreate idKey="backlog" label="Créer un ticket" context="(Backlog)" inputLabel="Titre du nouveau ticket (Backlog)" onCreate={onCreate} />}
                    </div>
                  </DropZone>
                )}
              </div>
            )
          })}
        </div>
        <DragOverlay>
          {activeTicket ? (
            <div className="rounded-button border border-action bg-surface px-4 py-3 text-sm font-semibold text-heading shadow-primary">
              #{activeTicket.ticket_number} · {activeTicket.title}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
      {!readOnly && <p className="mt-2 text-xs text-muted">{filtering ? 'Avec un filtre actif, un ticket peut changer de bloc, mais l’ordre des tickets ne se modifie pas.' : 'Glissez les tickets d’un bloc à l’autre.'}</p>}
    </div>
  )
}

function BulkMenu({ label, items }: { label: string; items: { label: string; onSelect: () => void }[] }) {
  return (
    <Menu
      label={`${label} (actions groupées)`}
      items={items}
      align="start"
      trigger={(props) => (
        <button {...props} type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded-button border border-line bg-surface px-4 py-1.5 text-sm font-semibold text-heading hover:bg-page">
          {label}
          <ChevronDown className="size-4" aria-hidden="true" />
        </button>
      )}
    />
  )
}
