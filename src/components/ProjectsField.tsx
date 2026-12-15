import type { Project } from '../types'

/** Choix des projets d'une personne (cases à cocher). */
export function ProjectsField({
  projects,
  selected,
  onChange,
  disabled,
}: {
  projects: Project[]
  selected: string[]
  onChange: (ids: string[]) => void
  disabled?: boolean
}) {
  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])

  return (
    <fieldset className="min-w-0">
      <legend className="block text-sm font-semibold text-ink">Projets</legend>
      {projects.length === 0 ? (
        <p className="mt-1 rounded-field border border-line bg-page px-3 py-2 text-sm text-muted">
          Aucun projet actif pour l’instant. Créez-en un depuis la page Projets pour pouvoir l’attribuer ici.
        </p>
      ) : (
        <div className="mt-1 max-h-48 w-full min-w-0 space-y-1 overflow-x-hidden overflow-y-auto rounded-field border border-field p-2">
          {projects.map((p) => (
            <label key={p.id} className="flex min-w-0 items-center gap-2 rounded px-2 py-1 text-sm hover:bg-periwinkle-soft">
              <input
                type="checkbox"
                className="h-4 w-4 shrink-0 rounded border-field accent-periwinkle-pressed"
                checked={selected.includes(p.id)}
                onChange={() => toggle(p.id)}
                disabled={disabled}
              />
              <span className="min-w-0 truncate" title={p.name}>
                {p.name}
              </span>
            </label>
          ))}
        </div>
      )}
    </fieldset>
  )
}
