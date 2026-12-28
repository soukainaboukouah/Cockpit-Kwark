import { Archive, FolderKanban, Pencil, Plus, RotateCcw } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { ProjectFormModal } from '../components/projects/ProjectFormModal'
import { Alert, Badge, Button, Card, ConfirmModal, EmptyState, Loader, Menu, PageHeader } from '../components/ui'
import { frenchError } from '../lib/errors'
import { plural } from '../lib/format'
import { notifyProjectsChanged } from '../lib/projects'
import { supabase } from '../lib/supabase'
import { PROJECT_COLUMNS, projectDotClass } from '../lib/tickets'
import type { Project } from '../types'

function countBy(rows: { project_id: string }[]) {
  const map = new Map<string, number>()
  for (const r of rows) map.set(r.project_id, (map.get(r.project_id) ?? 0) + 1)
  return map
}

export function ProjectsPage() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'super_admin'

  const [projects, setProjects] = useState<Project[]>([])
  const [openTickets, setOpenTickets] = useState(new Map<string, number>())
  const [members, setMembers] = useState(new Map<string, number>())
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const [form, setForm] = useState<{ project?: Project } | null>(null)
  const [toggling, setToggling] = useState<Project | null>(null)

  const load = useCallback(async () => {
    setLoadError(null)
    const [projectsRes, ticketsRes, membersRes] = await Promise.all([
      supabase.from('projects').select(PROJECT_COLUMNS).order('name'),
      supabase.from('tickets').select('project_id').neq('status', 'fait'),
      supabase.from('project_members').select('project_id'),
    ])
    const err = projectsRes.error ?? ticketsRes.error ?? membersRes.error
    if (err) {
      setLoadError(frenchError(err, 'Impossible de charger les projets.'))
    } else {
      setProjects(projectsRes.data as unknown as Project[])
      setOpenTickets(countBy(ticketsRes.data as { project_id: string }[]))
      setMembers(countBy(membersRes.data as { project_id: string }[]))
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const refresh = () => {
    void load()
    notifyProjectsChanged()
  }

  const active = useMemo(() => projects.filter((p) => p.status === 'actif'), [projects])
  const archived = useMemo(() => projects.filter((p) => p.status === 'archive'), [projects])

  const toggleArchive = async (project: Project) => {
    const status = project.status === 'actif' ? 'archive' : 'actif'
    const { error } = await supabase.from('projects').update({ status }).eq('id', project.id)
    if (error) throw new Error(frenchError(error, 'L’opération a échoué. Réessayez.'))
    refresh()
  }

  const renderCard = (p: Project) => (
    <Card key={p.id} className="flex flex-col transition-shadow has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-action focus-within:shadow-primary hover:shadow-primary">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className={`mt-2 h-2.5 w-2.5 shrink-0 rounded-full ${projectDotClass(p.id)}`} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg">
            <Link to={`/projets/${p.id}`} className="rounded-field after:absolute after:inset-0 after:rounded-card">
              {p.name}
            </Link>
          </h2>
          <p className="mt-1 line-clamp-2 min-h-10 text-sm text-muted">{p.description || 'Aucune description.'}</p>
        </div>
        {p.status === 'archive' && <Badge>Archivé</Badge>}
        <div className="relative z-10 -mt-1 -mr-2 shrink-0">
          <Menu
            label={`Actions du projet ${p.name}`}
            items={[
              { label: 'Modifier', icon: <Pencil className="size-4" aria-hidden="true" />, onSelect: () => setForm({ project: p }) },
              ...(isAdmin ? [{ label: p.status === 'actif' ? 'Archiver' : 'Réactiver', icon: p.status === 'actif' ? <Archive className="size-4" aria-hidden="true" /> : <RotateCcw className="size-4" aria-hidden="true" />, danger: p.status === 'actif', onSelect: () => setToggling(p) }] : []),
            ]}
          />
        </div>
      </div>
      <p className="mt-4 text-sm text-muted">
        <span className="font-semibold text-ink">{plural(openTickets.get(p.id) ?? 0, 'ticket ouvert', 'tickets ouverts')}</span>
        {' · '}
        {plural(members.get(p.id) ?? 0, 'membre')}
      </p>
    </Card>
  )

  return (
    <div>
      <PageHeader
        eyebrow="Pilotage"
        title="Projets"
        description={loading ? undefined : plural(active.length, 'projet actif', 'projets actifs')}
        actions={
          isAdmin && (
            <Button onClick={() => setForm({})}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Nouveau projet
            </Button>
          )
        }
      />

      <div className="mt-8">
        {loading ? (
          <Loader label="Chargement des projets…" />
        ) : loadError ? (
          <div>
            <Alert tone="error">{loadError}</Alert>
            <Button variant="secondary" className="mt-4" onClick={() => { setLoading(true); void load() }}>
              Réessayer
            </Button>
          </div>
        ) : projects.length === 0 ? (
          <EmptyState
            icon={FolderKanban}
            title="Aucun projet pour l’instant"
            description={isAdmin ? 'Créez le premier projet pour commencer à suivre des tickets.' : 'Une super admin doit vous ajouter à un projet pour qu’il apparaisse ici.'}
            action={isAdmin && <Button onClick={() => setForm({})}>Créer un projet</Button>}
          />
        ) : (
          <>
            {active.length === 0 ? (
              <EmptyState icon={FolderKanban} title="Aucun projet actif" description="Tous les projets sont archivés." />
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{active.map(renderCard)}</div>
            )}

            {archived.length > 0 && (
              <div className="mt-10">
                <Button variant="ghost" onClick={() => setShowArchived((v) => !v)} aria-expanded={showArchived}>
                  {showArchived ? 'Masquer' : 'Afficher'} les projets archivés ({archived.length})
                </Button>
                {showArchived && <div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{archived.map(renderCard)}</div>}
              </div>
            )}
          </>
        )}
      </div>

      {form && (
        <ProjectFormModal project={form.project} canManageMembers={isAdmin} onClose={() => setForm(null)} onChanged={refresh} />
      )}

      <ConfirmModal
        open={!!toggling}
        title={toggling?.status === 'actif' ? 'Archiver ce projet ?' : 'Réactiver ce projet ?'}
        confirmLabel={toggling?.status === 'actif' ? 'Archiver' : 'Réactiver'}
        onClose={() => setToggling(null)}
        onConfirm={() => toggleArchive(toggling!)}
      >
        {toggling?.status === 'actif' ? (
          <>
            <p>
              Le projet <strong className="text-ink">{toggling?.name}</strong> sera archivé : il ne pourra plus recevoir de nouveaux
              tickets. Les tickets existants restent consultables.
            </p>
            <p>Un projet n’est jamais supprimé : vous pourrez le réactiver à tout moment.</p>
          </>
        ) : (
          <p>
            Le projet <strong className="text-ink">{toggling?.name}</strong> redeviendra actif et pourra de nouveau recevoir des tickets.
          </p>
        )}
      </ConfirmModal>
    </div>
  )
}
