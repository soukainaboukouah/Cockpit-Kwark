import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { Alert, Button, Modal, SelectField, Spinner, TextField, cx } from '../components/ui'
import { ProjectsField } from '../components/ProjectsField'
import { supabase } from '../lib/supabase'
import { edgeFunctionError, frenchError } from '../lib/errors'
import { fetchAssignableProjects } from '../lib/projects'
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from '../lib/roles'
import { KWARK_DOMAIN, validateKwarkEmail } from '../lib/validation'
import { ROLES, type Profile, type Project, type ProjectMember, type Role } from '../types'

const roleBadge: Record<Role, string> = {
  super_admin: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  membre: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  collaborateur: 'bg-slate-100 text-slate-700 ring-slate-200',
}

function RoleBadge({ role }: { role: Role }) {
  return (
    <span className={cx('inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', roleBadge[role])}>
      {ROLE_LABELS[role]}
    </span>
  )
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
    if (wasMe) await refreshProfile()
    void load()
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Administration des utilisateurs</h1>
          <p className="mt-1 text-sm text-slate-600">
            Créez les comptes de l’équipe (adresses {KWARK_DOMAIN} uniquement) et gérez leurs rôles.
          </p>
        </div>
        <Button
          onClick={() => {
            setSuccess(null)
            setCreating(true)
          }}
        >
          + Créer un utilisateur
        </Button>
      </div>

      {success && (
        <Alert tone="success" className="mt-6">
          <div className="flex items-start justify-between gap-4">
            <span>{success}</span>
            <button onClick={() => setSuccess(null)} className="text-emerald-700 hover:text-emerald-900" aria-label="Fermer">
              ×
            </button>
          </div>
        </Alert>
      )}

      <div className="mt-6">
        <TextField
          label="Rechercher"
          placeholder="Nom ou e-mail"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-sm"
        />
      </div>

      <div className="mt-4 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
        {loading ? (
          <div className="flex items-center justify-center gap-3 px-6 py-16 text-slate-600" role="status">
            <Spinner className="text-indigo-600" /> Chargement des utilisateurs…
          </div>
        ) : loadError ? (
          <div className="p-6">
            <Alert tone="error">{loadError}</Alert>
            <Button variant="secondary" className="mt-4" onClick={() => void load()}>
              Réessayer
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <p className="px-6 py-16 text-center text-sm text-slate-500">
            {profiles.length === 0 ? 'Aucun utilisateur pour l’instant.' : 'Aucun utilisateur ne correspond à cette recherche.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-600 uppercase">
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
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {p.full_name || <span className="text-slate-400 italic">Sans nom</span>}
                      {p.id === me?.id && <span className="ml-2 text-xs font-normal text-slate-500">(vous)</span>}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{p.email}</td>
                    <td className="px-4 py-3">
                      <RoleBadge role={p.role} />
                    </td>
                    <td className="px-4 py-3 text-slate-600">{projectsByUser.get(p.id)?.length ?? 0}</td>
                    <td className="px-4 py-3 text-slate-600">{dateFormat.format(new Date(p.created_at))}</td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        variant="secondary"
                        className="px-3 py-1.5"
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
      </div>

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
        <TextField label="Nom complet" value={fullName} onChange={(e) => setFullName(e.target.value)} autoFocus required />
        <TextField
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
        <p className="text-xs text-slate-500">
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
      onSaved(user.full_name || user.email, isMe)
    } catch (err) {
      setError(frenchError(err, 'Les modifications n’ont pas pu être enregistrées. Réessayez.'))
      setSaving(false)
    }
  }

  return (
    <Modal title="Modifier l’utilisateur" open onClose={() => !saving && onClose()}>
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="rounded-lg bg-slate-50 px-4 py-3 text-sm">
          <p className="font-medium text-slate-900">{user.full_name || 'Sans nom'}</p>
          <p className="text-slate-600">{user.email}</p>
        </div>
        <RoleSelect value={role} onChange={setRole} />
        {losingAdmin && (
          <Alert tone="warning">
            Attention : vous modifiez votre propre rôle. Vous n’aurez plus accès à l’administration.
          </Alert>
        )}
        <ProjectsField projects={projects} selected={projectIds} onChange={setProjectIds} />
        {currentProjectIds.length > 0 && projects.length === 0 && (
          <p className="text-xs text-slate-500">Cette personne est rattachée à {currentProjectIds.length} projet(s).</p>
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
