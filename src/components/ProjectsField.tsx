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
    <fieldset>
      <legend className="block text-sm font-medium text-slate-800">Projets</legend>
      {projects.length === 0 ? (
        <p className="mt-1 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-500 ring-1 ring-inset ring-slate-200">
          Aucun projet pour l’instant. La gestion des projets arrivera à la prochaine étape ; vous pourrez alors les
          attribuer ici.
        </p>
      ) : (
        <div className="mt-1 max-h-48 space-y-1 overflow-y-auto rounded-lg p-2 ring-1 ring-inset ring-slate-300">
          {projects.map((p) => (
            <label key={p.id} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                checked={selected.includes(p.id)}
                onChange={() => toggle(p.id)}
                disabled={disabled}
              />
              {p.name}
            </label>
          ))}
        </div>
      )}
    </fieldset>
  )
}
