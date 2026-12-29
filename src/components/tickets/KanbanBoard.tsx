import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type KeyboardCoordinateGetter,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { ChevronDown, ChevronRight, ChevronUp, ListChecks } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Avatar, Button, IssueTypeBadge, PointsBadge, PriorityBadge, cx } from '../ui'
import { PRIORITY_CONFIG, STATUS_CONFIG } from '../ui'
import { plural } from '../../lib/format'
import { pointsOf } from '../../lib/sprints'
import { formatHours } from '../../lib/timesheet'
import { compareBacklog } from '../../lib/tickets'
import { rowLinkProps, type TicketNavState } from '../../lib/ticketContext'
import { TICKET_STATUSES, type MemberOption, type Ticket, type TicketStatus } from '../../types'
import { AssigneeControl } from './AssigneeControl'
import { AiBadge } from './AiBadge'
import { EpicTag } from './ParentTags'
import { SourceBadge } from './SourceBadge'
import { StatusMenu } from './StatusMenu'

// Pointeur d'abord (souris/tactile), sinon recouvrement (clavier).
const collision: CollisionDetection = (args) => {
  const within = pointerWithin(args)
  return within.length > 0 ? within : rectIntersection(args)
}

/*
 * Clavier : par défaut une flèche ne déplace la carte que de 25 pixels. Ici, flèche droite/bas = colonne
 * suivante, flèche gauche/haut = colonne précédente (dans l'ordre À faire, En cours, Bloqué, Fait).
 */
const columnKeyboard: KeyboardCoordinateGetter = (event, { context: { active, droppableRects, collisionRect } }) => {
  const step = event.code === 'ArrowRight' || event.code === 'ArrowDown' ? 1 : event.code === 'ArrowLeft' || event.code === 'ArrowUp' ? -1 : 0
  if (step === 0 || !active || !collisionRect) return undefined
  event.preventDefault()
  const cx = collisionRect.left + collisionRect.width / 2
  const cy = collisionRect.top + collisionRect.height / 2
  const rects = TICKET_STATUSES.map((s) => droppableRects.get(s))
  let current = rects.findIndex((r) => r && cx >= r.left && cx <= r.left + r.width && cy >= r.top && cy <= r.top + r.height)
  if (current === -1) current = TICKET_STATUSES.indexOf((active.data.current as { status?: TicketStatus } | undefined)?.status ?? 'a_faire')
  const next = rects[current + step]
  if (!next) return undefined
  return { x: next.left + (next.width - collisionRect.width) / 2, y: next.top + 12 }
}

/** Options d'affichage communes aux cartes (le mini-Kanban de « Mon travail » en utilise plusieurs). */
export interface CardOptions {
  /** Nom du projet affiché sur la carte (utile quand les tickets viennent de plusieurs projets). */
  projectName?: (ticket: Ticket) => string | null
  /** Bouton ou lien d'action sous la carte. Il est hors de la zone de glisser-déposer. */
  action?: (ticket: Ticket) => ReactNode
  /** Adresse de la fiche du ticket et contexte à lui transmettre : toute la carte devient cliquable. */
  open?: (ticket: Ticket) => { to: string; state: TicketNavState }
  /** Cartes compactes (gros volumes) : numéro, titre sur 2 lignes, point de priorité, projet ; temps passé et action au survol et au focus. */
  compact?: boolean
  /** Temps passé sur le ticket, en minutes (cartes compactes) ; `null` = pas encore connu. */
  timeSpent?: (ticket: Ticket) => number | null
  /** Tableau de sprint : Epic du ticket, numéros des tickets qui le bloquent, sous-tâches à déplier dans la carte. */
  parentOf?: (ticket: Ticket) => Ticket | null
  blockersOf?: (ticket: Ticket) => number[]
  subtasks?: {
    of: (ticket: Ticket) => Ticket[]
    isOpen: (ticket: Ticket) => boolean
    onToggle: (ticket: Ticket) => void
    onStatus: (subtask: Ticket, status: TicketStatus) => void
  }
  /** Assignation en un clic sur la carte (M'assigner / Me retirer / choisir une autre personne). */
  assign?: { meId: string | null; members: MemberOption[]; onAssign: (ticket: Ticket, assigneeId: string | null) => void }
}

/** Sous-tâches d'un ticket : un compteur « 2/3 » qui se déplie dans la carte. Jamais des cartes séparées. */
function CardSubtasks({ ticket, options, readOnly }: { ticket: Ticket; options: CardOptions; readOnly: boolean }) {
  const s = options.subtasks!
  const items = s.of(ticket)
  const navigate = useNavigate()
  if (items.length === 0) return null
  const expanded = s.isOpen(ticket)
  const done = items.filter((c) => c.status === 'fait').length
  const id = `sous-taches-${ticket.id}`
  return (
    <div className="mt-2 border-t border-line pt-1.5">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={id}
        aria-label={`${done}/${items.length} ${items.length > 1 ? 'sous-tâches' : 'sous-tâche'}, ticket n° ${ticket.ticket_number}`}
        onClick={() => s.onToggle(ticket)}
        className="flex min-h-8 w-full items-center gap-1.5 rounded-field text-xs font-semibold text-muted hover:text-ink"
      >
        {expanded ? <ChevronDown className="size-4" aria-hidden="true" /> : <ChevronRight className="size-4" aria-hidden="true" />}
        <ListChecks className="size-3.5" aria-hidden="true" />
        <span className="tabular-nums">
          {done}/{items.length}
        </span>{' '}
        {items.length > 1 ? 'sous-tâches' : 'sous-tâche'}
      </button>
      <ul id={id} hidden={!expanded} aria-label={`Sous-tâches du ticket n° ${ticket.ticket_number}`} className="space-y-1 pt-1">
        {expanded &&
          items.map((c) => {
            const link = options.open?.(c)
            return (
              <li key={c.id} {...(link ? rowLinkProps(navigate, link.to, link.state) : {})} className="cursor-pointer rounded-field bg-page px-2 py-1.5">
                <Link to={link?.to ?? `/tickets/${c.ticket_number}`} state={link?.state} className={cx('text-xs font-semibold [overflow-wrap:anywhere] hover:underline', c.status === 'fait' ? 'text-muted' : 'text-heading')}>
                  <span className={cx('text-muted', c.status === 'fait' && 'line-through')}>#{c.ticket_number}</span> {c.title}
                </Link>
                <div className="mt-0.5">
                  <StatusMenu ticket={c} readOnly={readOnly} onChange={(status) => s.onStatus(c, status)} />
                </div>
              </li>
            )
          })}
      </ul>
    </div>
  )
}

/** Carte du tableau de sprint : titre, type, numéro, points et personne ; blocage et sous-tâches quand il y en a. */
function CardView({ ticket, assigneeName, lifted = false, readOnly = false, options }: { ticket: Ticket; assigneeName: string | null; lifted?: boolean; readOnly?: boolean; options: CardOptions }) {
  const navigate = useNavigate()
  const open = options.open?.(ticket)
  const link = open && !lifted ? rowLinkProps(navigate, open.to, open.state) : null
  const done = ticket.status === 'fait'
  const blocked = ticket.status === 'bloque'
  const blockers = done ? [] : (options.blockersOf?.(ticket) ?? [])
  const parent = options.parentOf?.(ticket) ?? null
  const pressing = !done && (ticket.priority === 'urgente' || ticket.priority === 'haute')
  return (
    <div
      {...link}
      className={cx(
        'rounded-button border bg-surface p-3 shadow-card',
        blocked ? 'border-warning' : 'border-line',
        link && (blocked ? 'cursor-pointer hover:border-warning-ink' : 'cursor-pointer hover:border-field'),
        lifted && 'rotate-1 shadow-primary ring-2 ring-periwinkle-pressed',
      )}
    >
      <p className={cx('font-semibold [overflow-wrap:anywhere]', done ? 'text-muted' : 'text-heading')}>
        {lifted ? ticket.title : <Link to={open?.to ?? `/tickets/${ticket.ticket_number}`} state={open?.state} className="hover:underline">{ticket.title}</Link>}
      </p>
      {blockers.length > 0 && <p className="mt-1.5 text-xs font-bold text-warning-ink">Bloqué par {blockers.map((n) => `#${n}`).join(', ')}</p>}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <IssueTypeBadge type={ticket.issue_type} />
          <span className={cx('text-xs text-muted', done && 'line-through')}>#{ticket.ticket_number}</span>
          {pressing && <PriorityBadge priority={ticket.priority} />}
        </span>
        <span className="ml-auto flex items-center gap-1.5">
          <PointsBadge points={ticket.story_points} className={done ? 'bg-success-soft text-success-ink' : undefined} />
          {lifted || !options.assign ? (
            assigneeName && <Avatar name={assigneeName} />
          ) : (
            <AssigneeControl
              compact
              ticketNumber={ticket.ticket_number}
              assigneeId={ticket.assignee_id}
              assigneeName={assigneeName}
              meId={options.assign.meId}
              members={options.assign.members}
              onAssign={(id) => options.assign!.onAssign(ticket, id)}
              showName={false}
            />
          )}
        </span>
      </div>
      {(parent || ticket.source === 'helpdesk' || ticket.ai_status) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 empty:hidden">
          <EpicTag parent={parent} />
          <SourceBadge source={ticket.source} />
          <AiBadge status={ticket.ai_status} />
        </div>
      )}
      {!lifted && options.subtasks && <CardSubtasks ticket={ticket} options={options} readOnly={readOnly} />}
    </div>
  )
}

/** Carte compacte : trois lignes (numéro et priorité, titre sur 2 lignes, projet). Le détail s'affiche au survol et au focus. */
function CompactCardView({ ticket, lifted = false, projectName = null, open }: { ticket: Ticket; lifted?: boolean; projectName?: string | null; open?: { to: string; state: TicketNavState } }) {
  const navigate = useNavigate()
  const link = open && !lifted ? rowLinkProps(navigate, open.to, open.state) : null
  const priority = PRIORITY_CONFIG[ticket.priority]
  return (
    <div
      {...link}
      className={cx(
        'rounded-button border border-line bg-surface px-3 py-2 shadow-card',
        link && 'cursor-pointer hover:border-field',
        lifted && 'rotate-1 shadow-primary ring-2 ring-periwinkle-pressed',
      )}
    >
      <div className="flex items-center gap-2">
        <IssueTypeBadge type={ticket.issue_type} />
        <span className="text-xs font-semibold text-muted">#{ticket.ticket_number}</span>
        <span aria-hidden="true" title={`Priorité ${priority.label.toLowerCase()}`} className={cx('size-2.5 shrink-0 rounded-full', priority.dot)} />
        <span className="sr-only">Priorité {priority.label.toLowerCase()}</span>
        <AiBadge status={ticket.ai_status} />
      </div>
      <p className="mt-1 line-clamp-2 text-sm font-semibold text-heading [overflow-wrap:anywhere]">
        {lifted ? ticket.title : <Link to={open?.to ?? `/tickets/${ticket.ticket_number}`} state={open?.state} className="hover:underline">{ticket.title}</Link>}
      </p>
      <div className="mt-1 flex min-h-8 items-end">{projectName && <p className="truncate text-xs text-muted">{projectName}</p>}</div>
    </div>
  )
}

function CompactDraggableCard({ ticket, readOnly, options }: { ticket: Ticket; readOnly: boolean; options: CardOptions }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: ticket.id, disabled: readOnly, data: { status: ticket.status } })
  const action = options.action?.(ticket)
  const minutes = options.timeSpent?.(ticket)
  return (
    // « group » : la ligne du bas (temps passé + action) apparaît au survol et dès que le focus entre dans la carte.
    <div className={cx('group relative min-w-0', isDragging && 'opacity-40')}>
      <div
        ref={setNodeRef}
        {...attributes}
        {...listeners}
        role="group"
        aria-label={`Ticket ${ticket.ticket_number} : ${ticket.title}`}
        className={cx('min-w-0 rounded-button outline-offset-2', !readOnly && 'cursor-grab active:cursor-grabbing')}
      >
        <CompactCardView ticket={ticket} projectName={options.projectName?.(ticket) ?? null} open={options.open?.(ticket)} />
      </div>
      {/* Hors de la zone de glisser-déposer : un clic sur l'action ne démarre jamais un déplacement. */}
      {(action || minutes !== undefined) && (
        <div className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-between gap-2 rounded-field bg-surface/95 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:static [@media(hover:none)]:mx-1.5 [@media(hover:none)]:mt-1 [@media(hover:none)]:opacity-100">
          <span className="min-w-0 flex-1 truncate text-xs text-muted tabular-nums">{minutes == null ? '' : minutes > 0 ? `${formatHours(minutes)} h passées` : 'Pas d’heures'}</span>
          {options.assign && !!options.assign.meId && ticket.assignee_id === options.assign.meId && (
            <AssigneeControl
              ticketNumber={ticket.ticket_number}
              assigneeId={ticket.assignee_id}
              assigneeName={null}
              meId={options.assign.meId}
              members={options.assign.members}
              onAssign={(id) => options.assign!.onAssign(ticket, id)}
              showName={false}
            />
          )}
          {action}
        </div>
      )}
    </div>
  )
}

function DraggableCard({ ticket, assigneeName, readOnly, options }: { ticket: Ticket; assigneeName: string | null; readOnly: boolean; options: CardOptions }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({ id: ticket.id, disabled: readOnly, data: { status: ticket.status } })
  return (
    <div
      ref={(el) => {
        setNodeRef(el)
        // Espace / Entrée ne saisissent la carte que si le focus est sur elle, jamais sur un de ses boutons.
        setActivatorNodeRef(el)
      }}
      {...attributes}
      {...listeners}
      // Le lien du titre est déjà un élément interactif : on évite le rôle « button » imbriqué.
      role="group"
      aria-label={`Ticket ${ticket.ticket_number} : ${ticket.title}`}
      className={cx('min-w-0 rounded-button outline-offset-2', !readOnly && 'cursor-grab active:cursor-grabbing', isDragging && 'opacity-40')}
    >
      <CardView ticket={ticket} assigneeName={assigneeName} readOnly={readOnly} options={options} />
    </div>
  )
}

/** Repli de la colonne « Fait » : le compteur reste visible, la liste s'ouvre à la demande. */
export interface DoneFold {
  open: boolean
  onToggle: () => void
  /** Fenêtre d'affichage des tickets terminés (jours), écrite dans le compteur. */
  days: number
}

function Column({
  status,
  tickets,
  assigneeName,
  readOnly,
  dragging,
  options,
  limit,
  moreHref,
  fold,
  fixedHeight,
  doneLimit,
}: {
  status: TicketStatus
  tickets: Ticket[]
  assigneeName: (id: string | null) => string | null
  readOnly: boolean
  dragging: boolean
  options: CardOptions
  limit?: number
  moreHref?: (status: TicketStatus) => string
  fold?: DoneFold
  fixedHeight: boolean
  /** Tableau de sprint : les cartes au-delà de ce nombre se déplient sur place. */
  doneLimit?: number
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status })
  const cfg = STATUS_CONFIG[status]
  const folded = !!fold && !fold.open
  const [showAll, setShowAll] = useState(false)
  const max = limit ?? (showAll ? undefined : doneLimit)
  const shown = max !== undefined && !folded ? tickets.slice(0, max) : tickets
  const hidden = tickets.length - shown.length
  const bodyId = `col-body-${status}`
  const background = isOver ? 'bg-periwinkle-soft' : fixedHeight ? 'bg-neutral-soft' : 'bg-neutral-soft/70'
  const header = (
    <h3
      id={`col-${status}`}
      className={cx('flex items-center gap-2 px-1 pb-3 text-sm', fixedHeight && cx('sticky top-0 z-10 -mx-3 rounded-t-card px-4 pt-3', background))}
    >
      <span aria-hidden="true" className={cx('h-2.5 w-2.5 rounded-full', cfg.dot)} />
      {cfg.label}
      <span className="ml-auto flex items-center gap-2">
        {fold && !folded && (
          <Button variant="ghost" size="sm" onClick={fold.onToggle} aria-expanded={true} aria-controls={bodyId}>
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
            Replier
            <span className="sr-only"> la colonne « Fait »</span>
          </Button>
        )}
        <span className="text-xs font-semibold text-muted" aria-label={plural(tickets.length, 'ticket')}>
          {tickets.length}
        </span>
        {fixedHeight && <span className="rounded-badge bg-surface px-2 py-0.5 text-xs font-bold text-heading tabular-nums">{plural(pointsOf(tickets), 'pt')}</span>}
      </span>
    </h3>
  )
  const body = (
    <div id={bodyId} className="flex flex-1 flex-col gap-3">
      {folded ? (
        <div className="rounded-button border border-dashed border-divider px-3 py-4 text-center">
          <p className="text-sm text-ink">{plural(tickets.length, 'fait', 'faits')} ces {fold!.days} derniers jours</p>
          <Button variant="secondary" size="sm" className="mt-2" onClick={fold!.onToggle} aria-expanded={false} aria-controls={bodyId} disabled={tickets.length === 0}>
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
            Afficher
            <span className="sr-only"> les tickets faits</span>
          </Button>
        </div>
      ) : (
        <>
          {shown.map((t) =>
            options.compact ? (
              <CompactDraggableCard key={t.id} ticket={t} readOnly={readOnly} options={options} />
            ) : (
              <DraggableCard key={t.id} ticket={t} assigneeName={assigneeName(t.assignee_id)} readOnly={readOnly} options={options} />
            ),
          )}
          {tickets.length === 0 && (
            <p className="rounded-button border border-dashed border-divider px-3 py-6 text-center text-xs text-muted">
              {dragging && !readOnly ? 'Déposez le ticket ici' : 'Aucun ticket'}
            </p>
          )}
          {doneLimit !== undefined && tickets.length > doneLimit && (
            <button type="button" aria-expanded={showAll} onClick={() => setShowAll(!showAll)} className="min-h-8 rounded-field px-1 text-left text-sm font-semibold text-periwinkle-pressed hover:underline">
              {showAll ? 'Réduire la liste' : `+ ${plural(hidden, 'autre ticket', 'autres tickets')} · ${plural(pointsOf(tickets.slice(doneLimit)), 'pt')}`}
            </button>
          )}
          {hidden > 0 && moreHref && (
            <Link to={moreHref(status)} className="rounded-button px-2 py-2 text-center text-sm font-semibold text-periwinkle-pressed hover:bg-surface hover:underline">
              + {hidden} {hidden > 1 ? 'autres' : 'autre'}
              <span className="sr-only"> : voir la liste des tickets « {cfg.label} »</span>
            </Link>
          )}
        </>
      )}
    </div>
  )
  return (
    <section
      ref={setNodeRef}
      aria-labelledby={`col-${status}`}
      className={cx(
        'flex min-w-0 flex-col rounded-card transition-colors',
        fixedHeight ? 'max-h-[60dvh] md:h-(--col-h) md:max-h-none md:w-72 md:shrink-0 xl:w-auto' : 'min-h-48 p-3',
        background,
        isOver && 'ring-2 ring-periwinkle-pressed',
      )}
    >
      {fixedHeight ? (
        // Colonne à hauteur fixe : seule la liste défile, l'en-tête (avec son compteur) reste collé en haut.
        <div className="relative min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          {header}
          {body}
        </div>
      ) : (
        <>
          {header}
          {body}
        </>
      )}
    </section>
  )
}

/** Hauteur des colonnes (440 px au moins) = hauteur de la fenêtre moins ce qui est au-dessus du tableau (variable CSS `--col-h`). */
function useColumnHeight(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!enabled || !el) return
    const update = () => {
      const top = el.getBoundingClientRect().top + window.scrollY
      el.style.setProperty('--col-h', `${Math.max(440, Math.floor(window.innerHeight - top - BOTTOM_GAP))}px`)
    }
    update()
    window.addEventListener('resize', update)
    const observer = new ResizeObserver(update)
    observer.observe(document.body)
    return () => {
      window.removeEventListener('resize', update)
      observer.disconnect()
    }
  }, [enabled])
  return ref
}

/** Cartes « Fait » affichées d'emblée dans un tableau de sprint. */
const DONE_LIMIT = 5
/** Place laissée sous le tableau : marge de la page et bouton flottant « Signaler ». */
const BOTTOM_GAP = 136

/** Tableau Kanban : glisser-déposer d'un ticket d'une colonne à l'autre = changement de statut. */
export function KanbanBoard({
  tickets,
  assigneeName,
  readOnly,
  onMove,
  options = {},
  columnsClassName = 'md:grid-cols-2 xl:grid-cols-4',
  sort = compareBacklog,
  columnLimit,
  moreHref,
  doneFold,
  fixedHeight = false,
}: {
  tickets: Ticket[]
  assigneeName: (id: string | null) => string | null
  readOnly: boolean
  onMove: (ticket: Ticket, status: TicketStatus) => void
  options?: CardOptions
  /** Classes de la grille de colonnes (le mini-Kanban s'adapte à la largeur de son conteneur). */
  columnsClassName?: string
  /** Tri de chaque colonne (sauf « Fait », triée par date de résolution). Par défaut : priorité puis date de création. */
  sort?: (a: Ticket, b: Ticket) => number
  /** Nombre de tickets affichés par colonne ; les autres sont derrière le lien « + N autres » (`moreHref`). */
  columnLimit?: number
  moreHref?: (status: TicketStatus) => string
  /** Colonne « Fait » repliable (compteur toujours visible). */
  doneFold?: DoneFold
  /** Tableau de sprint : points par colonne, colonnes à hauteur fixe (celle de la fenêtre), défilement interne, en-tête collé : la page ne s'allonge plus. */
  fixedHeight?: boolean
}) {
  const [activeId, setActiveId] = useState<string | null>(null)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: columnKeyboard }),
  )

  const byStatus = useMemo(() => {
    const map = new Map<TicketStatus, Ticket[]>(TICKET_STATUSES.map((s) => [s, []]))
    for (const t of tickets) map.get(t.status)!.push(t)
    for (const [status, list] of map) {
      if (status === 'fait') list.sort((a, b) => (b.resolved_at ?? '').localeCompare(a.resolved_at ?? ''))
      else list.sort(sort)
    }
    return map
  }, [tickets, sort])
  const gridRef = useColumnHeight(fixedHeight)

  const active = activeId ? tickets.find((t) => t.id === activeId) : undefined
  const label = (id: string | number) => {
    const t = tickets.find((x) => x.id === id)
    return t ? `ticket ${t.ticket_number}` : 'ticket'
  }
  const column = (id: string | number | undefined) =>
    TICKET_STATUSES.includes(id as TicketStatus) ? STATUS_CONFIG[id as TicketStatus].label : null

  const announcements: Announcements = {
    onDragStart: ({ active }) => `Vous avez saisi le ${label(active.id)}.`,
    onDragOver: ({ active, over }) => (column(over?.id) ? `Le ${label(active.id)} est au-dessus de la colonne « ${column(over?.id)} ».` : undefined),
    onDragEnd: ({ active, over }) =>
      column(over?.id) ? `Le ${label(active.id)} a été déposé dans la colonne « ${column(over?.id)} ».` : `Le ${label(active.id)} a été reposé à sa place.`,
    onDragCancel: ({ active }) => `Déplacement du ${label(active.id)} annulé.`,
  }

  const handleDragStart = (e: DragStartEvent) => setActiveId(String(e.active.id))
  const handleDragEnd = (e: DragEndEvent) => {
    setActiveId(null)
    const ticket = tickets.find((t) => t.id === e.active.id)
    const target = e.over?.id as TicketStatus | undefined
    if (ticket && target && TICKET_STATUSES.includes(target) && ticket.status !== target) onMove(ticket, target)
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            'Pour déplacer ce ticket : Espace pour le saisir, flèches pour choisir une autre colonne, Espace pour le déposer, Échap pour annuler. Le statut peut aussi se changer depuis la fiche du ticket.',
        },
      }}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <div
        ref={gridRef}
        className={cx(
          'grid gap-4',
          // Hauteur fixe : sur tablette les 4 colonnes restent sur une ligne (défilement horizontal du tableau) pour que la page ne s'allonge pas.
          fixedHeight ? 'md:flex md:overflow-x-auto md:pb-2 xl:grid xl:grid-cols-4 xl:overflow-visible xl:pb-0' : columnsClassName,
        )}
      >
        {TICKET_STATUSES.map((s) => (
          <Column
            key={s}
            status={s}
            tickets={byStatus.get(s)!}
            assigneeName={assigneeName}
            readOnly={readOnly}
            dragging={!!activeId}
            options={options}
            limit={columnLimit}
            moreHref={moreHref}
            fold={s === 'fait' ? doneFold : undefined}
            fixedHeight={fixedHeight}
            doneLimit={fixedHeight && s === 'fait' ? DONE_LIMIT : undefined}
          />
        ))}
      </div>
      <DragOverlay>
        {active ? (
          options.compact ? (
            <CompactCardView ticket={active} projectName={options.projectName?.(active) ?? null} lifted />
          ) : (
            <CardView ticket={active} assigneeName={assigneeName(active.assignee_id)} options={options} lifted />
          )
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}
