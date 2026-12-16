import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { Plus, Users, X } from 'lucide-react'
import { Alert, Badge, Button, Card, EmptyState, Input, Loader, Modal, PageHeader, SelectField, type BadgeTone } from '../components/ui'
import { ProjectsField } from '../components/ProjectsField'
import { supabase } from '../lib/supabase'
import { edgeFunctionError, frenchError } from '../lib/errors'
import { fetchAssignableProjects } from '../lib/projects'
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from '../lib/roles'
import { KWARK_DOMAIN, validateKwarkEmail } from '../lib/validation'
import { ROLES, type Profile, type Project, type ProjectMember, type Role } from '../types'

const roleTone: Record<Role, BadgeTone> = {
  super_admin: 'primary',
  membre: 'success',
  collaborateur: 'neutral',
}

function RoleBadge({ role }: { role: Role }) {
  return <Badge tone={roleTone[role]}>{ROLE_LABELS[role]}</Badge>
}

function RoleSelect({ value, onChange, disabled }: { value: Role; onChange: (r: Role) => void; disabled?: boolean }) {
  return (
    <SelectField
      label="Rôle"
      value={value}
      onChange={(e) => onChange(e.target.value as Role)}
      disabled={disabled}
      hint={ROLE_DESCRIPTIONS[value]}
    >
      {ROLES.map((r) => (
        <option key={r} value={r}>
          {ROLE_LABELS[r]}
        </option>
      ))}
    </SelectField>
  )
}

/** Nom affiché : le nom complet, sinon la partie de l'e-mail avant le @ (la personne n'a pas encore complété son profil). */
const displayName = (p: Pick<Profile, 'full_name' | 'email'>) => p.full_name.trim() || p.email.split('@')[0]

const dateFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })

export function AdminUsersPage() {
  const { profile: me, refreshProfile } = useAuth()
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [members, setMembers] = useState<ProjectMember[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [success, setSuccess] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<Profile | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    const [profilesRes, membersRes, projectsList] = await Promise.all([
      supabase.from('profiles').select('id, full_name, email, role, created_at').order('full_name'),
      supabase.from('project_members').select('project_id, user_id'),
      fetchAssignableProjects().catch(() => [] as Project[]),
    ])
    if (profilesRes.error || membersRes.error) {
      setLoadError(frenchError(profilesRes.error ?? membersRes.error, 'Impossible de charger la liste des utilisateurs.'))
    } else {
      setProfiles(profilesRes.data as Profile[])
      setMembers(membersRes.data as ProjectMember[])
      setProjects(projectsList)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const projectsByUser = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const m of members) map.set(m.user_id, [...(map.get(m.user_id) ?? []), m.project_id])
    return map
  }, [members])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return profiles
    return profiles.filter((p) => p.full_name.toLowerCase().includes(q) || p.email.includes(q))
  }, [profiles, search])

  const onCreated = (email: string) => {
    setCreating(false)
    setSuccess(`Compte créé : une invitation a été envoyée à ${email}.`)
    void load()
  }

  const onSaved = async (name: string, wasMe: boolean) => {
    setEditing(null)
    setSuccess(`Modifications enregistrées pour ${name}.`)
    if (wasMe) await refreshProfile(true)
    void load()
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Administration"
        title="Utilisateurs"
        description={`Créez les comptes de l’équipe (adresses ${KWARK_DOMAIN} uniquement) et gérez leurs rôles.`}
        actions={
          <Button
            onClick={() => {
              setSuccess(null)
              setCreating(true)
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Créer un utilisateur
          </Button>
        }
      />

      {success && (
        <Alert tone="success" className="mt-6">
          <div className="flex items-start justify-between gap-4">
            <span>{success}</span>
            <button onClick={() => setSuccess(null)} className="rounded p-0.5 hover:bg-success/20" aria-label="Fermer">
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </Alert>
      )}

      <div className="mt-6">
        <Input
          label="Rechercher"
          placeholder="Nom ou e-mail"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-sm"
        />
      </div>

      <Card padding="none" className="mt-4 overflow-hidden">
        {loading ? (
          <Loader label="Chargement des utilisateurs…" />
        ) : loadError ? (
          <div className="p-6">
            <Alert tone="error">{loadError}</Alert>
            <Button variant="secondary" className="mt-4" onClick={() => void load()}>
              Réessayer
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Users}
            className="rounded-none border-0"
            title={profiles.length === 0 ? 'Aucun utilisateur pour l’instant' : 'Aucun résultat'}
            description={profiles.length === 0 ? undefined : 'Aucun utilisateur ne correspond à cette recherche.'}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-line text-sm">
              <thead className="bg-page text-left text-xs font-semibold tracking-[0.1em] text-muted uppercase">
                <tr>
                  <th className="px-4 py-3">Nom</th>
                  <th className="px-4 py-3">E-mail</th>
                  <th className="px-4 py-3">Rôle</th>
                  <th className="px-4 py-3">Projets</th>
                  <th className="px-4 py-3">Créé le</th>
                  <th className="px-4 py-3">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-page">
                    <td className="px-4 py-3 font-semibold text-ink">
                      {displayName(p)}
                      {!p.full_name.trim() && (
                        <Badge tone="warning" className="ml-2 align-middle">
                          Profil incomplet
                        </Badge>
                      )}
                      {p.id === me?.id && <span className="ml-2 text-xs font-normal text-muted">(vous)</span>}
                    </td>
                    <td className="px-4 py-3 text-muted">{p.email}</td>
                    <td className="px-4 py-3">
                      <RoleBadge role={p.role} />
                    </td>
                    <td className="px-4 py-3 text-muted">{projectsByUser.get(p.id)?.length ?? 0}</td>
                    <td className="px-4 py-3 text-muted">{dateFormat.format(new Date(p.created_at))}</td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setSuccess(null)
                          setEditing(p)
                        }}
                      >
                        Modifier
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <CreateUserModal open={creating} onClose={() => setCreating(false)} onCreated={onCreated} projects={projects} />
      {editing && (
        <EditUserModal
          user={editing}
          isMe={editing.id === me?.id}
          currentProjectIds={projectsByUser.get(editing.id) ?? []}
          projects={projects}
          onClose={() => setEditing(null)}
          onSaved={onSaved}
        />
      )}
    </div>
  )
}

function CreateUserModal({
  open,
  onClose,
  onCreated,
  projects,
}: {
  open: boolean
  onClose: () => void
  onCreated: (email: string) => void
  projects: Project[]
}) {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('collaborateur')
  const [projectIds, setProjectIds] = useState<string[]>([])
  const [emailError, setEmailError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const reset = () => {
    setFullName('')
    setEmail('')
    setRole('collaborateur')
    setProjectIds([])
    setEmailError(null)
    setError(null)
  }

  const close = () => {
    if (submitting) return
    reset()
    onClose()
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!fullName.trim()) return setError('Le nom complet est obligatoire.')
    const emailCheck = validateKwarkEmail(email)
    setEmailError(emailCheck)
    if (emailCheck) return

    setSubmitting(true)
    const cleanEmail = email.trim().toLowerCase()
    const { error: fnError } = await supabase.functions.invoke('invite-user', {
      body: { full_name: fullName.trim(), email: cleanEmail, role, project_ids: projectIds },
    })
    setSubmitting(false)
    if (fnError) return setError(await edgeFunctionError(fnError))
    reset()
    onCreated(cleanEmail)
  }

  return (
    <Modal title="Créer un utilisateur" open={open} onClose={close}>
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input label="Nom complet" value={fullName} onChange={(e) => setFullName(e.target.value)} autoFocus required />
        <Input
          label="Adresse e-mail"
          type="email"
          placeholder={`prenom.nom${KWARK_DOMAIN}`}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value)
            if (emailError) setEmailError(null)
          }}
          onBlur={() => email && setEmailError(validateKwarkEmail(email))}
          error={emailError}
          hint={`Uniquement une adresse ${KWARK_DOMAIN}.`}
          required
        />
        <RoleSelect value={role} onChange={setRole} />
        <ProjectsField projects={projects} selected={projectIds} onChange={setProjectIds} />
        <p className="text-xs text-muted">
          La personne recevra un e-mail d’invitation pour choisir son mot de passe.
        </p>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={close} disabled={submitting}>
            Annuler
          </Button>
          <Button type="submit" loading={submitting}>
            {submitting ? 'Envoi de l’invitation…' : 'Créer et inviter'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function EditUserModal({
  user,
  isMe,
  currentProjectIds,
  projects,
  onClose,
  onSaved,
}: {
  user: Profile
  isMe: boolean
  currentProjectIds: string[]
  projects: Project[]
  onClose: () => void
  onSaved: (name: string, wasMe: boolean) => void
}) {
  const [role, setRole] = useState<Role>(user.role)
  const [projectIds, setProjectIds] = useState<string[]>(currentProjectIds)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const losingAdmin = isMe && user.role === 'super_admin' && role !== 'super_admin'

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (losingAdmin && !window.confirm('Vous allez perdre l’accès à l’administration. Continuer ?')) return

    setSaving(true)
    try {
      if (role !== user.role) {
        const { error: roleError } = await supabase.from('profiles').update({ role }).eq('id', user.id)
        if (roleError) throw roleError
      }
      const toAdd = projectIds.filter((id) => !currentProjectIds.includes(id))
      const toRemove = currentProjectIds.filter((id) => !projectIds.includes(id))
      if (toAdd.length > 0) {
        const { error: addError } = await supabase
          .from('project_members')
          .insert(toAdd.map((project_id) => ({ project_id, user_id: user.id })))
        if (addError) throw addError
      }
      if (toRemove.length > 0) {
        const { error: removeError } = await supabase
          .from('project_members')
          .delete()
          .eq('user_id', user.id)
          .in('project_id', toRemove)
        if (removeError) throw removeError
      }
      onSaved(displayName(user), isMe)
    } catch (err) {
      setError(frenchError(err, 'Les modifications n’ont pas pu être enregistrées. Réessayez.'))
      setSaving(false)
    }
  }

  return (
    <Modal title="Modifier l’utilisateur" open onClose={() => !saving && onClose()}>
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="rounded-field border border-line bg-page px-4 py-3 text-sm">
          <p className="font-semibold text-ink">{displayName(user)}</p>
          <p className="text-muted">{user.email}</p>
        </div>
        <RoleSelect value={role} onChange={setRole} />
        {losingAdmin && (
          <Alert tone="warning">
            Attention : vous modifiez votre propre rôle. Vous n’aurez plus accès à l’administration.
          </Alert>
        )}
        <ProjectsField projects={projects} selected={projectIds} onChange={setProjectIds} />
        {currentProjectIds.length > 0 && projects.length === 0 && (
          <p className="text-xs text-muted">Cette personne est rattachée à {currentProjectIds.length} projet(s).</p>
        )}
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Annuler
          </Button>
          <Button type="submit" loading={saving}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
