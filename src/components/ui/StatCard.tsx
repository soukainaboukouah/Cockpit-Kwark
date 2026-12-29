import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cx } from './cx'

/**
 * Carte d'indicateur : un libellé, un grand chiffre, une phrase d'explication.
 * Avec `to`, toute la carte est un lien (vers la liste filtrée correspondante) ; `tone="danger"` la met en rouge.
 */
export function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  tone = 'default',
  to,
  children,
}: {
  icon: LucideIcon
  label: string
  value: string
  hint: string
  tone?: 'default' | 'danger'
  to?: string
  /** Contenu libre sous la phrase (ex. une barre de progression). */
  children?: ReactNode
}) {
  const body = (
    <>
      <span className="flex items-start gap-2 text-sm font-semibold text-muted sm:min-h-10">
        <Icon className={cx('mt-0.5 h-4 w-4 shrink-0', tone === 'danger' ? 'text-danger-ink' : 'text-periwinkle-pressed')} aria-hidden="true" />
        <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
      </span>
      <span className={cx('mt-3 block text-4xl font-bold tracking-tight tabular-nums', tone === 'danger' ? 'text-danger-ink' : 'text-heading')}>{value}</span>
      <span className={cx('mt-1 block text-xs [overflow-wrap:anywhere]', tone === 'danger' ? 'font-semibold text-danger-ink' : 'text-muted')}>{hint}</span>
      {children}
    </>
  )
  const base = 'block h-full rounded-card border p-5 shadow-card'
  if (to) {
    return (
      <Link to={to} className={cx(base, 'transition-colors', tone === 'danger' ? 'border-danger bg-danger-soft hover:bg-surface' : 'border-line bg-surface hover:border-periwinkle-pressed')}>
        {body}
      </Link>
    )
  }
  return <div className={cx(base, 'border-line bg-surface')}>{body}</div>
}
