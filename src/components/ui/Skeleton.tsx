import { cx } from './cx'

/** Bloc gris qui pulse : forme provisoire d'un texte, d'une ligne ou d'une carte pendant le chargement. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx('animate-pulse rounded-field bg-neutral-soft', className)} />
}

/**
 * Squelette de liste : `rows` lignes grises. Un texte caché annonce le chargement aux lecteurs d'écran.
 * À afficher à la place d'une liste ou d'un tableau tant que les données arrivent.
 */
export function SkeletonRows({ rows = 5, label = 'Chargement…', className }: { rows?: number; label?: string; className?: string }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className={cx('space-y-3', className)}>
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full" />
      ))}
    </div>
  )
}
