import type { ReactNode } from 'react'
import type { TicketPriority, TicketStatus } from '../../types'
import { cx } from './cx'

export type { TicketPriority, TicketStatus }

export type BadgeTone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger'

// Chaque couple fond/texte dépasse 4,5:1 (WCAG AA).
const tones: Record<BadgeTone, string> = {
  neutral: 'bg-neutral-soft text-muted',
  primary: 'bg-periwinkle-soft text-periwinkle-pressed',
  success: 'bg-success-soft text-success-ink',
  warning: 'bg-warning-soft text-warning-ink',
  danger: 'bg-danger-soft text-danger-ink',
}

export function Badge({
  tone = 'neutral',
  dotClass,
  className,
  children,
}: {
  tone?: BadgeTone
  /** Classe de couleur de fond d'une petite pastille devant le texte (ex. « bg-danger »). */
  dotClass?: string
  className?: string
  children: ReactNode
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-badge px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        tones[tone],
        className,
      )}
    >
      {dotClass && <span className={cx('h-1.5 w-1.5 rounded-full', dotClass)} aria-hidden="true" />}
      {children}
    </span>
  )
}

/* ---- Statuts d'un ticket ---- */

export const STATUS_CONFIG: Record<TicketStatus, { label: string; tone: BadgeTone; dot: string }> = {
  a_faire: { label: 'À faire', tone: 'neutral', dot: 'bg-status-todo' },
  en_cours: { label: 'En cours', tone: 'primary', dot: 'bg-periwinkle' },
  bloque: { label: 'Bloqué', tone: 'danger', dot: 'bg-danger' },
  fait: { label: 'Fait', tone: 'success', dot: 'bg-success' },
}

export function StatusBadge({ status, className }: { status: TicketStatus; className?: string }) {
  const c = STATUS_CONFIG[status]
  return (
    <Badge tone={c.tone} dotClass={c.dot} className={className}>
      {c.label}
    </Badge>
  )
}

/* ---- Priorités d'un ticket ---- */

export const PRIORITY_CONFIG: Record<TicketPriority, { label: string; tone: BadgeTone; dot: string }> = {
  basse: { label: 'Basse', tone: 'neutral', dot: 'bg-status-todo' },
  normale: { label: 'Normale', tone: 'primary', dot: 'bg-periwinkle' },
  haute: { label: 'Haute', tone: 'warning', dot: 'bg-warning' },
  urgente: { label: 'Urgente', tone: 'danger', dot: 'bg-danger' },
}

export function PriorityBadge({ priority, className }: { priority: TicketPriority; className?: string }) {
  const c = PRIORITY_CONFIG[priority]
  return (
    <Badge tone={c.tone} className={className}>
      {c.label}
    </Badge>
  )
}
