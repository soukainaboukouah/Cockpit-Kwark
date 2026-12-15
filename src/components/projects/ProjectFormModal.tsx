import { Search } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Alert, Avatar, Badge, Button, Input, Loader, Modal, Textarea } from '../ui'
import { supabase } from '../../lib/supabase'
import { frenchError } from '../../lib/errors'
import { PROJECT_COLUMNS } from '../../lib/tickets'
import { ROLE_LABELS } from '../../lib/roles'
import type { Profile, Project } from '../../types'

type Person = Pick<Profile, 'id' | 'full_name' | 'email' | 'role'>

/**
 * Création / modification d'un projet.
 * Seules les super admins choisissent les membres (règle de F1 : elles seules gèrent project_members).
 */
export function ProjectFormModal({
  project,
  canManageMembers,
  onClose,
  onChanged,
}: {
  /** Absent = création. */
  project?: Project
  canManageMembers: boolean
  onClose: () => void
  /** Appelé dès que la base a changé (pour rafraîchir la liste derrière la fenêtre). */
  onChanged: () => void
}) {
  const [current, setCurrent] = useState<Project | undefined>(project)
  const [name, setName] = useState(project?.name ?? '')
  const [description, setDescription] = useState(project?.description ?? '')
  const [people, setPeople] = useState<Person[]>([])
  const [initialMembers, setInitialMembers] = useState<string[]>([])
  const [memberIds, setMemberIds] = useState<string[]>([])
  const [loadingPeople, setLoadingPeople] = useState(canManageMembers)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [search, setSearch] = useState('')

  useEffect(() => {
    if (!canManageMembers) return
    let active = true
    ;(async () => {
      const [peopleRes, membersRes] = await Promise.all([
        supabase.from('profiles').select('id, full_name, email, role').order('full_name'),
        project
          ? supabase.from('project_members').select('user_id').eq('project_id', project.id)
          : Promise.resolve({ data: [] as { user_id: string }[], error: null }),
      ])
      if (!active) return
      if (peopleRes.error || membersRes.error) {
        setError(frenchError(peopleRes.error ?? membersRes.error, 'La liste des personnes n’a pas pu être chargée.'))
      } else {
        // Seuls les comptes « membre » peuvent être rattachés à un projet depuis cette liste.
        setPeople((peopleRes.data as Person[]).filter((p) => p.role === 'membre'))
        const ids = (membersRes.data ?? []).map((m) => m.user_id)
        setInitialMembers(ids)
        setMemberIds(ids)
      }
      setLoadingPeople(false)
    })()
    return () => {
      active = false
    }
  }, [canManageMembers, project])

  const SEARCH_THRESHOLD = 8
  const shownPeople = useMemo(() => {
    const q = search.trim().toLowerCase()
    return q ? people.filter((p) => (p.full_name || '').toLowerCase().includes(q) || p.email.toLowerCase().includes(q)) : people
  }, [people, search])

  const toggle = (id: string) => setMemberIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!name.trim()) return setError('Le nom du projet est obligatoire.')

    setSaving(true)
    try {
      let saved = current
      if (saved) {
        const { error: updateError } = await supabase
          .from('projects')
          .update({ name: name.trim(), description: description.trim() })
          .eq('id', saved.id)
        if (updateError) throw updateError
      } else {
        const { data, error: insertError } = await supabase
          .from('projects')
          .insert({ name: name.trim(), description: description.trim() })
          .select(PROJECT_COLUMNS)
          .single()
        if (insertError) throw insertError
        saved = data as unknown as Project
        setCurrent(saved)
      }
      onChanged()

      if (canManageMembers) {
        const toAdd = memberIds.filter((id) => !initialMembers.includes(id))
        const toRemove = initialMembers.filter((id) => !memberIds.includes(id))
        try {
          if (toAdd.length > 0) {
            const { error: addError } = await supabase
              .from('project_members')
              .insert(toAdd.map((user_id) => ({ project_id: saved!.id, user_id })))
            if (addError) throw addError
            setInitialMembers((prev) => [...prev, ...toAdd])
          }
          if (toRemove.length > 0) {
            const { error: removeError } = await supabase
              .from('project_members')
              .delete()
              .eq('project_id', saved.id)
              .in('user_id', toRemove)
            if (removeError) throw removeError
            setInitialMembers((prev) => prev.filter((id) => !toRemove.includes(id)))
          }
        } catch (membersError) {
          throw new Error(
            `Le projet est enregistré, mais ses membres n’ont pas pu l’être : ${frenchError(membersError)} Cliquez de nouveau sur Enregistrer pour réessayer.`,
          )
        }
        onChanged()
      }
      onClose()
    } catch (err) {
      setError(err instanceof Error && err.message.startsWith('Le projet est enregistré') ? err.message : frenchError(err, 'Le projet n’a pas pu être enregistré. Réessayez.'))
      setSaving(false)
    }
  }

  return (
    <Modal title={project ? 'Modifier le projet' : 'Nouveau projet'} open onClose={() => !saving && onClose()}>
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input label="Nom du projet" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoFocus required />
        <Textarea
          label="Description"
          hint="Quelques mots pour présenter le projet (facultatif)."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={2000}
          rows={3}
        />
        {canManageMembers && (
          <fieldset className="min-w-0">
            <legend className="text-sm font-semibold text-ink">Membres du projet</legend>
            {loadingPeople ? (
              <Loader label="Chargement des personnes…" className="py-4" />
            ) : people.length === 0 ? (
              <p className="mt-1.5 text-sm text-muted">Aucun compte « membre » à ajouter pour l’instant.</p>
            ) : (
              <div className="mt-1.5 space-y-2">
                {people.length > SEARCH_THRESHOLD && (
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
                    <Input
                      label="Rechercher une personne"
                      hideLabel
                      placeholder="Rechercher une personne"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="[&_input]:pl-9"
                    />
                  </div>
                )}
                <div className="max-h-56 w-full min-w-0 space-y-1 overflow-x-hidden overflow-y-auto rounded-field border border-field p-2">
                  {shownPeople.length === 0 && <p className="px-2 py-2 text-sm text-muted">Aucune personne ne correspond à « {search} ».</p>}
                  {shownPeople.map((p) => (
                    <label key={p.id} className="flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-field px-2 py-1.5 text-sm hover:bg-periwinkle-soft">
                      <input
                        type="checkbox"
                        className="h-4 w-4 shrink-0 accent-periwinkle-pressed"
                        checked={memberIds.includes(p.id)}
                        onChange={() => toggle(p.id)}
                      />
                      <Avatar name={p.full_name || p.email} size={24} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-ink" title={p.full_name || p.email}>
                          {p.full_name || p.email}
                        </span>
                        {p.full_name && (
                          <span className="block truncate text-xs text-muted" title={p.email}>
                            {p.email}
                          </span>
                        )}
                      </span>
                      <Badge tone="primary" className="ml-auto shrink-0">
                        {ROLE_LABELS[p.role]}
                      </Badge>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </fieldset>
        )}
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-3 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Annuler
          </Button>
          <Button type="submit" loading={saving}>
            {saving ? 'Enregistrement…' : project || current ? 'Enregistrer' : 'Créer le projet'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
