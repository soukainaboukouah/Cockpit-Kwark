/** Barre d'avancement verte (enfants terminés). Le chiffre est toujours écrit à côté : la barre ne porte jamais seule l'information. */
export function ProgressBar({ done, total, label }: { done: number; total: number; label: string }) {
  const percent = total === 0 ? 0 : Math.round((done / total) * 100)
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-valuetext={`${done} sur ${total}`} className="h-1.5 overflow-hidden rounded-full bg-divider">
      <div className="h-full rounded-full bg-success" style={{ width: `${percent}%` }} />
    </div>
  )
}
