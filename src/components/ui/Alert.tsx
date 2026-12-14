import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { cx } from './cx'

export type AlertTone = 'error' | 'success' | 'info' | 'warning'

const styles: Record<AlertTone, { box: string; Icon: typeof Info }> = {
  error: { box: 'border-danger/40 bg-danger-soft text-danger-ink', Icon: XCircle },
  success: { box: 'border-success/40 bg-success-soft text-success-ink', Icon: CheckCircle2 },
  info: { box: 'border-lavender bg-periwinkle-soft text-periwinkle-pressed', Icon: Info },
  warning: { box: 'border-warning/50 bg-warning-soft text-warning-ink', Icon: AlertTriangle },
}

export function Alert({ tone = 'info', children, className }: { tone?: AlertTone; children: ReactNode; className?: string }) {
  const { box, Icon } = styles[tone]
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cx('flex items-start gap-3 rounded-field border px-4 py-3 text-sm font-medium', box, className)}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  )
}
