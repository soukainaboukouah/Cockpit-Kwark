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
import { Check, ChevronDown, ChevronUp } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { DateText, Badge, Button, IssueTypeBadge, PointsBadge, PriorityBadge, cx } from '../ui'
import { PRIORITY_CONFIG, STATUS_CONFIG } from '../ui'
import { plural } from '../../lib/format'
import type { ChildProgress } from '../../lib/issueTypes'
import { formatHours } from '../../lib/timesheet'
import { compareBacklog } from '../../lib/tickets'
import { rowLinkProps, type TicketNavState } from '../../lib/ticketContext'
import { TICKET_STATUSES, type MemberOption, type Ticket, type TicketStatus } from '../../types'
import { AssigneeControl } from './AssigneeControl'
import { AiBadge } from './AiBadge'
import { EpicTag, SubtaskCount } from './ParentTags'
import { SourceBadge } from './SourceBadge'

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
  /** Afficher la personne assignée (inutile quand tous les tickets sont les miens). */
  showAssignee?: boolean
  /** Adresse de la fiche du ticket et contexte à lui transmettre : toute la carte devient cliquable. */
  open?: (ticket: Ticket) => { to: string; state: TicketNavState }
  /** Cartes compactes (gros volumes) : numéro, titre sur 2 lignes, point de priorité, projet ; temps passé et action au survol et au focus. */
  compact?: boolean
  /** Temps passé sur le ticket, en minutes (cartes compactes) ; `null` = pas encore connu. */
  timeSpent?: (ticket: Ticket) => number | null
  /** Epic ou ticket parent, et avancement des sous-tâches (Kanban d'un projet). */
  parentOf?: (ticket: Ticket) => Ticket | null
  subtasksOf?: (ticket: Ticket) => ChildProgress | null
  /** Assignation en un clic sur la carte (M'assigner / Me retirer / choisir une autre personne). */
  assign?: { meId: string | null; members: MemberOption[]; onAssign: (ticket: Ticket, assigneeId: string | null) => void }
}

function CardView({
  ticket,
  assigneeName,
  lifted = false,
  projectName = null,
  showAssignee = true,
  open,
  assign,
  parent = null,
  subtasks = null,
}: {
  ticket: Ticket
  assigneeName: string | null
  lifted?: boolean
  projectName?: string | null
  showAssignee?: boolean
  open?: { to: string; state: TicketNavState }
  assign?: CardOptions['assign']
  parent?: Ticket | null
  subtasks?: ChildProgress | null
}) {
  const navigate = useNavigate()
  const link = open && !lifted ? rowLinkProps(navigate, open.to, open.state) : null
  return (
    <div
      {...link}
      className={cx(
        'rounded-button border border-line bg-white p-4 shadow-card',
        link && 'cursor-pointer hover:border-field',
        lifted && 'rotate-1 shadow-primary ring-2 ring-periwinkle-pressed',
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <IssueTypeBadge type={ticket.issue_type} />
        <span className="text-xs font-semibold text-muted">#{ticket.ticket_number}</span>
        <SourceBadge source={ticket.source} />
        <AiBadge status={ticket.ai_status} />
        {ticket.status === 'fait' && ticket.resolved_at && (
          <Badge tone="success">
            <Check className="h-3 w-3" aria-hidden="true" />
            Résolu le <DateText value={ticket.resolved_at} />
          </Badge>
        )}
      </div>
      <p className="mt-2 font-semibold text-navy [overflow-wrap:anywhere]">
        {lifted ? ticket.title : <Link to={open?.to ?? `/tickets/${ticket.ticket_number}`} state={open?.state} className="hover:underline">{ticket.title}</Link>}
      </p>
      {projectName && <p className="mt-1 truncate text-xs text-muted">{projectName}</p>}
      {(parent || (subtasks && subtasks.total > 0)) && (
        <p className="mt-2 flex flex-wrap items-center gap-2">
          <EpicTag parent={parent} />
          <SubtaskCount progress={subtasks} />
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <PriorityBadge priority={ticket.priority} />
          <PointsBadge points={ticket.story_points} />
        </span>
        {lifted || !assign ? (
          showAssignee && (assigneeName ? <span className="text-xs text-muted">{assigneeName}</span> : <span className="text-xs text-muted">Non assigné</span>)
        ) : (
          <AssigneeControl
            compact
            ticketNumber={ticket.ticket_number}
            assigneeId={ticket.assignee_id}
            assigneeName={assigneeName}
            meId={assign.meId}
            members={assign.members}
            onAssign={(id) => assign.onAssign(ticket, id)}
            showName={false}
          />
        )}
      </div>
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
        'rounded-button border border-line bg-white px-3 py-2 shadow-card',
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
      <p className="mt-1 line-clamp-2 text-sm font-semibold text-navy [overflow-wrap:anywhere]">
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
        <div className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-between gap-2 rounded-field bg-white/95 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:static [@media(hover:none)]:mx-1.5 [@media(hover:none)]:mt-1 [@media(hover:none)]:opacity-100">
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
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: ticket.id, disabled: readOnly, data: { status: ticket.status } })
  const action = options.action?.(ticket)
  return (
    <div className={cx('min-w-0', isDragging && 'opacity-40')}>
      <div
        ref={setNodeRef}
        {...attributes}
        {...listeners}
        // Le lien du titre est déjà un élément interactif : on évite le rôle « button » imbriqué.
        role="group"
        aria-label={`Ticket ${ticket.ticket_number} : ${ticket.title}`}
        className={cx('min-w-0 rounded-button outline-offset-2', !readOnly && 'cursor-grab active:cursor-grabbing')}
      >
        <CardView ticket={ticket} assigneeName={assigneeName} projectName={options.projectName?.(ticket) ?? null} showAssignee={options.showAssignee ?? true} open={options.open?.(ticket)} assign={options.assign} parent={options.parentOf?.(ticket) ?? null} subtasks={options.subtasksOf?.(ticket) ?? null} />
      </div>
      {/* L'action est en dehors de la zone de glisser-déposer : un clic ne démarre jamais un déplacement. */}
      {action && <div className="mt-2">{action}</div>}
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
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status })
  const cfg = STATUS_CONFIG[status]
  const folded = !!fold && !fold.open
  const shown = limit !== undefined && !folded ? tickets.slice(0, limit) : tickets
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
          {hidden > 0 && moreHref && (
            <Link to={moreHref(status)} className="rounded-button px-2 py-2 text-center text-sm font-semibold text-periwinkle-pressed hover:bg-white hover:underline">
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

/** Hauteur des colonnes = hauteur de la fenêtre moins ce qui est au-dessus du tableau (variable CSS `--col-h`). */
function useColumnHeight(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!enabled || !el) return
    const update = () => {
      const top = el.getBoundingClientRect().top + window.scrollY
      el.style.setProperty('--col-h', `${Math.max(320, Math.floor(window.innerHeight - top - BOTTOM_GAP))}px`)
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
  /** Colonnes à hauteur fixe (celle de la fenêtre), défilement interne, en-tête collé : la page ne s'allonge plus. */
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
          />
        ))}
      </div>
      <DragOverlay>
        {active ? (
          options.compact ? (
            <CompactCardView ticket={active} projectName={options.projectName?.(active) ?? null} lifted />
          ) : (
            <CardView ticket={active} assigneeName={assigneeName(active.assignee_id)} projectName={options.projectName?.(active) ?? null} showAssignee={options.showAssignee ?? true} parent={options.parentOf?.(active) ?? null} subtasks={options.subtasksOf?.(active) ?? null} lifted />
          )
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}
