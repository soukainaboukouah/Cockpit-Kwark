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
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, ExternalLink, GripVertical, Link2, Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Badge, Button, Card, DatePicker, DateText, Input, Menu, PRIORITY_CONFIG, PriorityBadge, STATUS_CONFIG, StatusBadge, cx, useToast } from '../ui'
import { BACKLOG_GROUPS, moveItem, sortGroup, type Patch } from '../../lib/projectView'
import { PRIORITY_OPTIONS, STATUS_OPTIONS, TYPE_LABELS } from '../../lib/tickets'
import { rowLinkProps, type TicketNavState } from '../../lib/ticketContext'
import { formatTotal } from '../../lib/timesheet'
import { plural } from '../../lib/format'
import type { MemberOption, Ticket, TicketPriority, TicketStatus } from '../../types'
import { AiBadge } from './AiBadge'
import { AssigneeControl } from './AssigneeControl'
import { SourceBadge } from './SourceBadge'

/*
 * Colonnes (écran large seulement : dessous, chaque ligne s'empile). La largeur testée est celle du CONTENEUR,
 * pas de l'écran, car le menu latéral réduit la place disponible.
 */
const COLS =
  '@min-[1040px]:grid @min-[1040px]:grid-cols-[1.25rem_1.25rem_3.75rem_minmax(12rem,1fr)_6rem_7.5rem_7.5rem_5.5rem_5.5rem_4.5rem_2rem] @min-[1040px]:items-center'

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
  selected: boolean
  onSelect: (checked: boolean) => void
  onPatch: (ids: string[], patch: Patch, message: string) => void
  onAssign: (ticket: Ticket, assigneeId: string | null) => void
  readOnly: boolean
  /** Ordre manuel possible (groupe « À faire », aucun filtre actif). */
  sortable: boolean
  onMove?: (direction: -1 | 1) => void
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
      <div role="cell" className="flex items-center gap-x-3 @min-[1040px]:col-span-3">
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
      <div role="cell" className="min-w-0 basis-full @min-[1040px]:basis-auto">
        <Link to={p.open.to} state={p.open.state} className="font-semibold text-navy [overflow-wrap:anywhere] hover:underline">
          {t.title}
        </Link>
        <span className="mt-1 flex flex-wrap items-center gap-1.5 empty:hidden">
          <SourceBadge source={t.source} />
          {t.ticket_type && <Badge tone="neutral">{TYPE_LABELS[t.ticket_type]}</Badge>}
          <AiBadge status={t.ai_status} />
        </span>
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
            <button {...props} type="button" disabled={p.readOnly} aria-label={`Priorité du ticket n° ${t.ticket_number} : ${PRIORITY_CONFIG[t.priority].label}. Modifier`} className="inline-flex min-h-8 items-center gap-0.5 rounded-badge hover:bg-white disabled:opacity-100">
              <PriorityBadge priority={t.priority} />
              {!p.readOnly && <ChevronDown className="size-3.5 text-muted" aria-hidden="true" />}
            </button>
          )}
        />
      </div>
      <div role="cell">
        <Menu
          label={`Statut du ticket n° ${t.ticket_number}`}
          align="start"
          items={STATUS_OPTIONS.map((o) => ({
            label: o.label,
            checked: o.value === t.status,
            onSelect: () => o.value !== t.status && p.onPatch([t.id], { status: o.value }, `Ticket n° ${t.ticket_number} : « ${o.label} ».`),
          }))}
          trigger={(props) => (
            <button {...props} type="button" disabled={p.readOnly} aria-label={`Statut du ticket n° ${t.ticket_number} : ${STATUS_CONFIG[t.status].label}. Modifier`} className="inline-flex min-h-8 items-center gap-0.5 rounded-badge hover:bg-white disabled:opacity-100">
              <StatusBadge status={t.status} />
              {!p.readOnly && <ChevronDown className="size-3.5 text-muted" aria-hidden="true" />}
            </button>
          )}
        />
      </div>
      <div role="cell">
        <AssigneeControl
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
      <div role="cell" className="ml-auto @min-[1040px]:ml-0">
        <Menu
          label={`Actions du ticket n° ${t.ticket_number}`}
          items={[
            { label: 'Ouvrir', icon: <ExternalLink className="size-4" aria-hidden="true" />, onSelect: () => navigate(p.open.to, { state: p.open.state }) },
            { label: 'Copier le lien', icon: <Link2 className="size-4" aria-hidden="true" />, onSelect: () => void copyLink() },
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

/** Ligne « + Créer un ticket » en bas d'un groupe : titre puis Entrée, la ligne reste ouverte pour en saisir d'autres. */
function CreateRow({ status, onCreate }: { status: TicketStatus; onCreate: (status: TicketStatus, title: string) => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputId = `titre-${status}`
  const openedBefore = useRef(false)

  useEffect(() => {
    if (open) document.getElementById(inputId)?.focus()
    else if (openedBefore.current) document.getElementById(`creer-${status}`)?.focus()
    openedBefore.current = openedBefore.current || open
  }, [open, status, inputId])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const value = title.trim()
    if (!value) return setError('Saisissez un titre.')
    setBusy(true)
    setError(null)
    try {
      await onCreate(status, value)
      setTitle('')
      document.getElementById(inputId)?.focus()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Le ticket n’a pas pu être créé.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div role="row" className="border-t border-line px-4 py-2">
      <div role="cell">
        {open ? (
          <form
            onSubmit={(e) => void submit(e)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation()
                setOpen(false)
                setTitle('')
                setError(null)
              }
            }}
            className="flex flex-wrap items-start gap-2"
          >
            <Input
              id={inputId}
              label={`Titre du nouveau ticket (${STATUS_CONFIG[status].label})`}
              hideLabel
              placeholder="Titre du ticket, puis Entrée"
              value={title}
              maxLength={200}
              error={error}
              disabled={busy}
              onChange={(e) => setTitle(e.target.value)}
              className="min-w-0 flex-1 basis-64"
            />
            <Button type="submit" size="md" loading={busy}>
              Créer
            </Button>
            <Button type="button" variant="ghost" size="md" onClick={() => { setOpen(false); setTitle(''); setError(null) }}>
              Annuler
            </Button>
          </form>
        ) : (
          <button id={`creer-${status}`} type="button" onClick={() => setOpen(true)} className="inline-flex min-h-8 items-center gap-1.5 rounded-field px-1 text-sm font-semibold text-periwinkle-pressed hover:underline">
            <Plus className="size-4" aria-hidden="true" />
            Créer un ticket
            <span className="sr-only"> ({STATUS_CONFIG[status].label})</span>
          </button>
        )}
      </div>
    </div>
  )
}

/**
 * Backlog façon Jira : un tableau, un groupe par statut (En cours, À faire, Bloqué, Fait replié) avec le nombre de tickets
 * et les heures prévues. Priorité, statut, assigné et échéance se modifient sur place ; l'ordre de « À faire » se choisit
 * au glisser-déposer (ou avec « Monter / Descendre » au clavier) ; les cases à cocher ouvrent les actions groupées.
 */
export function BacklogTable({
  tickets,
  assigneeName,
  open,
  meId,
  members,
  spent,
  onPatch,
  onAssign,
  onReorder,
  onCreate,
  readOnly,
  filtering,
  projectName,
  projectId,
}: {
  tickets: Ticket[]
  assigneeName: (id: string | null) => string | null
  open: (ticket: Ticket) => { to: string; state: TicketNavState }
  meId: string | null
  members: MemberOption[]
  spent: Map<string, number>
  onPatch: (ids: string[], patch: Patch, message: string) => void
  onAssign: (ticket: Ticket, assigneeId: string | null) => void
  onReorder: (orderedIds: string[]) => void
  onCreate: (status: TicketStatus, title: string) => Promise<void>
  readOnly: boolean
  filtering: boolean
  projectName: string
  projectId: string
}) {
  const [collapsed, setCollapsed] = useState<Set<TicketStatus>>(new Set(['fait']))
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [activeId, setActiveId] = useState<string | null>(null)

  const groups = useMemo(() => BACKLOG_GROUPS.map((status) => ({ status, list: sortGroup(status, tickets.filter((t) => t.status === status)) })), [tickets])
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
  const todo = groups.find((g) => g.status === 'a_faire')!.list
  const label = (id: string | number) => {
    const t = tickets.find((x) => x.id === id)
    return t ? `ticket ${t.ticket_number}` : 'ticket'
  }
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Vous avez saisi le ${label(active.id)}.`,
    onDragOver: ({ active, over }) => (over ? `Le ${label(active.id)} est au-dessus du ${label(over.id)}.` : undefined),
    onDragEnd: ({ active, over }) => (over && over.id !== active.id ? `Le ${label(active.id)} a été déposé à la place du ${label(over.id)}.` : `Le ${label(active.id)} a été reposé à sa place.`),
    onDragCancel: ({ active }) => `Déplacement du ${label(active.id)} annulé.`,
  }
  const handleEnd = (e: DragEndEvent) => {
    setActiveId(null)
    if (!e.over || e.over.id === e.active.id) return
    const ids = todo.map((t) => t.id)
    const from = ids.indexOf(String(e.active.id))
    const to = ids.indexOf(String(e.over.id))
    if (from === -1 || to === -1) return
    onReorder(moveItem(ids, from, to))
  }
  const move = (id: string, direction: -1 | 1) => {
    const ids = todo.map((t) => t.id)
    const from = ids.indexOf(id)
    const to = from + direction
    if (from === -1 || to < 0 || to >= ids.length) return
    onReorder(moveItem(ids, from, to))
  }

  const toggleGroup = (status: TicketStatus) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(status)) next.delete(status)
      else next.add(status)
      return next
    })
  const allIds = tickets.map((t) => t.id)
  const allSelected = allIds.length > 0 && allIds.every((id) => selected.has(id))
  const selectedList = tickets.filter((t) => selected.has(t.id))
  const bulk = (patch: Patch, message: string) => {
    onPatch(selectedList.map((t) => t.id), patch, `${plural(selectedList.length, 'ticket')} : ${message}`)
    setSelected(new Set())
  }
  const activeTicket = activeId ? tickets.find((t) => t.id === activeId) : undefined

  return (
    <div>
      {selectedList.length > 0 && (
        <div role="region" aria-label="Actions groupées" className="mb-3 flex flex-wrap items-center gap-2 rounded-button border border-action bg-periwinkle-soft px-4 py-2">
          <span className="mr-2 text-sm font-semibold text-navy" aria-live="polite">
            {plural(selectedList.length, 'ticket sélectionné', 'tickets sélectionnés')}
          </span>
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
      <Card padding="none" className="@container overflow-hidden">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          accessibility={{
            announcements,
            screenReaderInstructions: {
              draggable: 'Pour changer l’ordre : Espace pour saisir la ligne, flèches haut et bas pour la déplacer, Espace pour la déposer, Échap pour annuler. Le menu « ⋯ » propose aussi Monter et Descendre.',
            },
          }}
          onDragStart={(e: DragStartEvent) => setActiveId(String(e.active.id))}
          onDragEnd={handleEnd}
          onDragCancel={() => setActiveId(null)}
        >
          <div role="table" aria-label={`Tickets du projet ${projectName}`}>
            <div role="rowgroup" className="hidden @min-[1040px]:block">
              <div role="row" className={cx('gap-x-3 border-b border-line bg-page px-4 py-2 text-xs font-semibold text-muted', COLS)}>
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
                <div role="columnheader">Priorité</div>
                <div role="columnheader">Statut</div>
                <div role="columnheader">Assigné</div>
                <div role="columnheader">Échéance</div>
                <div role="columnheader">Temps passé / prévu</div>
                <div role="columnheader">Mis à jour</div>
                <div role="columnheader"><span className="sr-only">Actions</span></div>
              </div>
            </div>
            {groups.map(({ status, list }) => {
              const isCollapsed = collapsed.has(status)
              const planned = list.reduce((sum, t) => sum + (t.estimate_minutes ?? 0), 0)
              return (
                <div role="rowgroup" key={status}>
                  <div role="row" className="bg-page/60">
                    <div role="cell" className="border-t border-line px-4 py-1.5">
                      <button
                        type="button"
                        onClick={() => toggleGroup(status)}
                        aria-expanded={!isCollapsed}
                        className="flex min-h-8 w-full items-center gap-2 rounded-field text-left text-sm font-semibold text-navy"
                      >
                        {isCollapsed ? <ChevronRight className="size-4 text-muted" aria-hidden="true" /> : <ChevronDown className="size-4 text-muted" aria-hidden="true" />}
                        <span className={cx('size-2.5 rounded-full', STATUS_CONFIG[status].dot)} aria-hidden="true" />
                        {STATUS_CONFIG[status].label}
                        <span className="font-normal text-muted">
                          {plural(list.length, 'ticket')}
                          {planned > 0 && ` · ${formatTotal(planned)} prévues`}
                        </span>
                      </button>
                    </div>
                  </div>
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
                        sortable={reorderOn && status === 'a_faire'}
                        onMove={status === 'a_faire' ? (d) => move(t.id, d) : undefined}
                        isFirst={i === 0}
                        isLast={i === list.length - 1}
                        projectId={projectId}
                      />
                    ))}
                  {!isCollapsed && list.length === 0 && (
                    <div role="row">
                      <div role="cell" className="border-t border-line px-4 py-3 text-sm text-muted">
                        {filtering ? 'Aucun ticket ne correspond aux filtres.' : 'Aucun ticket.'}
                      </div>
                    </div>
                  )}
                  {!isCollapsed && !readOnly && status !== 'fait' && <CreateRow status={status} onCreate={onCreate} />}
                </div>
              )
            })}
          </div>
          <DragOverlay>
            {activeTicket ? (
              <div className="rounded-button border border-action bg-white px-4 py-3 text-sm font-semibold text-navy shadow-primary">
                #{activeTicket.ticket_number} · {activeTicket.title}
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      </Card>
      {filtering && !readOnly && <p className="mt-2 text-xs text-muted">L’ordre de « À faire » ne se change que sans filtre actif.</p>}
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
        <button {...props} type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded-button border border-line bg-white px-4 py-1.5 text-sm font-semibold text-navy hover:bg-page">
          {label}
          <ChevronDown className="size-4" aria-hidden="true" />
        </button>
      )}
    />
  )
}
