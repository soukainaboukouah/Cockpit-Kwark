import { ArrowDown, Trash2, ArrowUp, ArrowUpDown, ChevronDown, ChevronLeft, ChevronRight, ExternalLink, Link2, Plus, Ticket as TicketIcon, UserMinus, UserPlus, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ConfirmByNumberModal } from '../components/tickets/ConfirmByNumberModal'
import { AiBadge } from '../components/tickets/AiBadge'
import { SourceBadge } from '../components/tickets/SourceBadge'
import { useTicketsRealtime } from '../lib/useTicketsRealtime'
import {
  Alert, Avatar, Button, buttonClass, Card, Checkbox, EmptyState, ErrorState, Input, Menu, Modal, PageHeader, PriorityBadge, SelectField,
  SkeletonRows, STATUS_CONFIG, StatusBadge, useToast, cx, type MenuEntry,
} from '../components/ui'
import { useAuth } from '../auth/AuthProvider'
import { notifyAssignment } from '../lib/email'
import { frenchError } from '../lib/errors'
import { formatShortDate, plural } from '../lib/format'
import { supabase } from '../lib/supabase'
import { listTrash, restoreTicket, trashTicket } from '../lib/trash'
import { PRIORITY_OPTIONS, PROJECT_COLUMNS, STATUS_OPTIONS, TICKET_COLUMNS } from '../lib/tickets'
import {
  BUILTIN_VIEWS, DEFAULT_SORT, NO_FILTER, PAGE_SIZE, filtersFromParams, isFiltering, loadSavedViews, matches, pageFromParams, sameView,
  sortFromParams, sortTickets, storeSavedViews, toParams, type Filters, type SavedView, type SortKey, type SortState,
} from '../lib/ticketList'
import type { MemberOption, Project, Ticket, TicketPriority, TicketStatus } from '../types'

type Patch = Partial<Pick<Ticket, 'status' | 'priority' | 'assignee_id'>>

const PATCH_KEYS: (keyof Patch)[] = ['status', 'priority', 'assignee_id']

/** « Tickets » : tous les tickets des projets accessibles (la base filtre selon le rôle), avec vues, tri, modification sur place et actions groupées. */
export function TicketsPage() {
  const { profile } = useAuth()
  const me = profile?.id
  const toast = useToast()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [people, setPeople] = useState<Map<string, string>>(new Map())
  const [members, setMembers] = useState<Map<string, MemberOption[]>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [savedViews, setSavedViews] = useState<SavedView[]>(() => (me ? loadSavedViews(me) : []))
  const [naming, setNaming] = useState(false)
  const [deleting, setDeleting] = useState<Ticket | null>(null)
  const [trashCount, setTrashCount] = useState<number | null>(null)

  // Filtres, tri et page vivent dans l'adresse : on les relit à chaque changement.
  const filters = useMemo(() => filtersFromParams(params), [params])
  const sort = useMemo(() => sortFromParams(params), [params])
  const page = pageFromParams(params)
  const update = useCallback(
    (next: { filters?: Filters; sort?: SortState; page?: number }) => {
      setParams(toParams(next.filters ?? filters, next.sort ?? sort, next.page ?? 1), { replace: true })
    },
    [filters, sort, setParams],
  )

  const load = useCallback(async () => {
    setError(null)
    const [ticketsRes, projectsRes, peopleRes, membersRes] = await Promise.all([
      supabase.from('tickets').select(TICKET_COLUMNS).order('created_at', { ascending: false }).limit(1000),
      supabase.from('projects').select(PROJECT_COLUMNS).order('name'),
      supabase.from('profiles').select('id, full_name, email'),
      supabase.from('project_members').select('project_id, profile:profiles(id, full_name, email)'),
    ])
    const err = ticketsRes.error ?? projectsRes.error ?? peopleRes.error ?? membersRes.error
    if (err) setError(frenchError(err, 'Impossible de charger les tickets.'))
    else {
      setTickets(ticketsRes.data as unknown as Ticket[])
      setProjects(projectsRes.data as unknown as Project[])
      setPeople(new Map((peopleRes.data as { id: string; full_name: string; email: string }[]).map((p) => [p.id, p.full_name || p.email])))
      const byProject = new Map<string, MemberOption[]>()
      for (const row of membersRes.data as unknown as { project_id: string; profile: MemberOption | null }[]) {
        if (!row.profile) continue
        byProject.set(row.project_id, [...(byProject.get(row.project_id) ?? []), row.profile])
      }
      for (const list of byProject.values()) list.sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email, 'fr'))
      setMembers(byProject)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const loadTrashCount = useCallback(() => {
    listTrash().then((rows) => setTrashCount(rows.length)).catch(() => setTrashCount(null))
  }, [])
  useEffect(() => {
    loadTrashCount()
  }, [loadTrashCount])

  useEffect(() => {
    if (me) setSavedViews(loadSavedViews(me))
  }, [me])

  // Temps réel : un ticket qui arrive ou change apparaît tout de suite, sans recharger.
  useTicketsRealtime(
    'page',
    undefined,
    (t) => setTickets((prev) => (prev.some((x) => x.id === t.id) ? prev.map((x) => (x.id === t.id ? t : x)) : [t, ...prev])),
    (id) => setTickets((prev) => prev.filter((x) => x.id !== id)),
    () => void load(),
  )

  const projectName = useMemo(() => new Map(projects.map((p) => [p.id, p.name])), [projects])
  const nameOf = useCallback((id: string | null) => (id ? (people.get(id) ?? 'Membre du projet') : ''), [people])

  const visible = useMemo(() => sortTickets(tickets.filter((t) => matches(t, filters, me)), sort, nameOf), [tickets, filters, sort, me, nameOf])
  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE))
  const current = Math.min(page, pages)
  const pageRows = useMemo(() => visible.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE), [visible, current])
  const filtering = isFiltering(filters)

  // On ne garde en sélection que des tickets encore affichés sur la page (jamais d'action sur des lignes invisibles).
  useEffect(() => {
    setSelected((prev) => {
      const ids = new Set(pageRows.map((t) => t.id))
      const next = new Set([...prev].filter((id) => ids.has(id)))
      return next.size === prev.size ? prev : next
    })
  }, [pageRows])

  /* ------------------------- Modifications (optimistes, avec « Annuler ») ------------------------- */

  const applyPatch = async (ids: string[], patch: Patch, message: string) => {
    const before = tickets.filter((t) => ids.includes(t.id))
    if (before.length === 0) return
    setTickets((list) => list.map((t) => (ids.includes(t.id) ? { ...t, ...patch } : t)))
    const { error: updateError } = await supabase.from('tickets').update(patch).in('id', ids)
    if (updateError) {
      setTickets((list) => list.map((t) => before.find((b) => b.id === t.id) ?? t))
      toast.error(frenchError(updateError, 'La modification n’a pas pu être enregistrée. Réessayez.'))
      return
    }
    if (patch.assignee_id && patch.assignee_id !== me) ids.forEach((id) => void notifyAssignment(id))
    toast.success(message, { action: { label: 'Annuler', onClick: () => void undo(before, patch) } })
  }

  const undo = async (before: Ticket[], patch: Patch) => {
    const keys = PATCH_KEYS.filter((k) => k in patch)
    // Les tickets qui avaient la même valeur d'origine sont remis en place en une seule requête.
    const groups = new Map<string, Ticket[]>()
    for (const t of before) {
      const key = JSON.stringify(keys.map((k) => t[k]))
      groups.set(key, [...(groups.get(key) ?? []), t])
    }
    setTickets((list) => list.map((t) => before.find((b) => b.id === t.id) ?? t))
    let failed = false
    for (const group of groups.values()) {
      const old = Object.fromEntries(keys.map((k) => [k, group[0][k]]))
      const { error: undoError } = await supabase.from('tickets').update(old).in('id', group.map((t) => t.id))
      if (undoError) failed = true
    }
    if (failed) {
      toast.error('L’annulation n’a pas pu être enregistrée : la liste va être rechargée.')
      void load()
    } else toast.info('Modification annulée.')
  }

  const setStatus = (t: Ticket, status: TicketStatus) =>
    status !== t.status && void applyPatch([t.id], { status }, `Ticket n° ${t.ticket_number} : « ${STATUS_CONFIG[status].label} ».`)
  const assign = (t: Ticket, assignee: string | null) =>
    assignee !== t.assignee_id &&
    void applyPatch(
      [t.id],
      { assignee_id: assignee },
      assignee ? `Ticket n° ${t.ticket_number} assigné à ${assignee === me ? 'vous' : nameOf(assignee)}.` : `Ticket n° ${t.ticket_number} : assignation retirée.`,
    )
  const isAdmin = profile?.role === 'super_admin'
  const canDelete = (t: Ticket) => isAdmin || !!(me && members.get(t.project_id)?.some((m) => m.id === me))
  const remove = async (t: Ticket) => {
    await trashTicket(t.id)
    setTickets((list) => list.filter((x) => x.id !== t.id))
    setTrashCount((n) => (n == null ? n : n + 1))
    toast.success(`Ticket n° ${t.ticket_number} supprimé. Il reste 30 jours dans la corbeille.`, {
      action: {
        label: 'Annuler',
        onClick: () => {
          restoreTicket(t.id)
            .then(() => { setTickets((list) => (list.some((x) => x.id === t.id) ? list : [t, ...list])); loadTrashCount(); toast.info(`Ticket n° ${t.ticket_number} restauré.`) })
            .catch((e: unknown) => toast.error(e instanceof Error ? e.message : 'La restauration a échoué.'))
        },
      },
    })
  }
  const copyLink = async (t: Ticket) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/tickets/${t.ticket_number}`)
      toast.success(`Lien du ticket n° ${t.ticket_number} copié.`)
    } catch {
      toast.error('Impossible de copier le lien : copiez l’adresse depuis la barre du navigateur.')
    }
  }

  /* ----------------------------------------- Vues ----------------------------------------- */

  const counts = useMemo(() => {
    const count = (f: Filters) => tickets.filter((t) => matches(t, f, me)).length
    return {
      builtin: BUILTIN_VIEWS.map((v) => count(v.filters)),
      saved: savedViews.map((v) => count(filtersFromParams(new URLSearchParams(v.search)))),
    }
  }, [tickets, savedViews, me])

  const saveView = (label: string) => {
    if (!me) return
    const view: SavedView = { id: crypto.randomUUID(), label, search: toParams(filters, DEFAULT_SORT, 1).toString() }
    const next = [...savedViews, view]
    setSavedViews(next)
    storeSavedViews(me, next)
    toast.success(`Vue « ${label} » enregistrée.`)
  }
  const removeView = (v: SavedView) => {
    if (!me) return
    const next = savedViews.filter((x) => x.id !== v.id)
    setSavedViews(next)
    storeSavedViews(me, next)
    toast.info(`Vue « ${v.label} » supprimée.`, {
      action: { label: 'Annuler', onClick: () => { setSavedViews((cur) => { const restored = [...cur, v]; storeSavedViews(me, restored); return restored }) } },
    })
  }
  const knownView = BUILTIN_VIEWS.some((v) => sameView(v.filters, filters)) || savedViews.some((v) => sameView(filtersFromParams(new URLSearchParams(v.search)), filters))

  /* --------------------------------------- Affichage --------------------------------------- */

  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => update({ filters: { ...filters, [key]: value } })
  const toggleSort = (key: SortKey) =>
    update({ sort: sort.key === key ? { key, dir: sort.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'creation' || key === 'numero' ? 'desc' : 'asc' } })
  const allOnPage = pageRows.length > 0 && pageRows.every((t) => selected.has(t.id))
  const someOnPage = pageRows.some((t) => selected.has(t.id))
  const selectedTickets = pageRows.filter((t) => selected.has(t.id))
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  // Assignés possibles pour la sélection : membres du projet si tous les tickets sont du même projet.
  const selectedProjects = new Set(selectedTickets.map((t) => t.project_id))
  const bulkMembers = selectedProjects.size === 1 ? (members.get([...selectedProjects][0]) ?? []) : []

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tickets"
        description={loading ? undefined : `${plural(visible.length, 'ticket')}${filtering ? ` sur ${tickets.length}` : ''}`}
        actions={
          <Link to="/tickets/corbeille" className={buttonClass('secondary', 'sm', 'min-h-10')}>
            <Trash2 className="size-4" aria-hidden="true" />
            Corbeille{trashCount ? ` (${trashCount})` : ''}
          </Link>
        }
      />

      {loading && <SkeletonRows rows={6} label="Chargement des tickets…" />}
      {error && <ErrorState message={error} onRetry={() => { setLoading(true); void load() }} />}

      {!loading && !error && (
        <>
          <nav aria-label="Vues" className="flex flex-wrap items-center gap-2">
            {BUILTIN_VIEWS.map((v, i) => (
              <ViewButton key={v.id} label={v.label} count={counts.builtin[i]} active={sameView(v.filters, filters)} onClick={() => update({ filters: { ...v.filters, query: filters.query } })} />
            ))}
            {savedViews.map((v, i) => {
              const f = filtersFromParams(new URLSearchParams(v.search))
              return (
                <span key={v.id} className="inline-flex items-center">
                  <ViewButton label={v.label} count={counts.saved[i]} active={sameView(f, filters)} onClick={() => update({ filters: { ...f, query: filters.query } })} className="rounded-r-none" />
                  <button
                    type="button"
                    onClick={() => removeView(v)}
                    aria-label={`Supprimer la vue « ${v.label} »`}
                    className="-ml-px inline-flex min-h-10 items-center rounded-r-button border border-field bg-white px-2 text-muted hover:bg-page hover:text-ink"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </span>
              )
            })}
            {filtering && !knownView && (
              <Button variant="ghost" size="sm" className="min-h-10" onClick={() => setNaming(true)}>
                <Plus className="size-4" aria-hidden="true" />
                Enregistrer cette vue
              </Button>
            )}
          </nav>

          <div className="flex flex-wrap items-end gap-3">
            <Input label="Rechercher un ticket" hideLabel placeholder="Rechercher un ticket" value={filters.query} onChange={(e) => set('query', e.target.value)} className="w-full sm:w-64" />
            <SelectField label="Projet" hideLabel value={filters.project} onChange={(e) => set('project', e.target.value)}>
              <option value="all">Projet : tous</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.status === 'archive' ? ' (archivé)' : ''}
                </option>
              ))}
            </SelectField>
            <SelectField label="Statut" hideLabel value={filters.status} onChange={(e) => set('status', e.target.value as Filters['status'])}>
              <option value="all">Statut : tous</option>
              <option value="ouverts">Statut : ouverts (pas faits)</option>
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </SelectField>
            <SelectField label="Priorité" hideLabel value={filters.priority} onChange={(e) => set('priority', e.target.value as Filters['priority'])}>
              <option value="all">Priorité : toutes</option>
              {PRIORITY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </SelectField>
            <SelectField label="Origine" hideLabel value={filters.source} onChange={(e) => set('source', e.target.value as Filters['source'])}>
              <option value="all">Origine : toutes</option>
              <option value="helpdesk">Helpdesk</option>
              <option value="interne">Interne</option>
            </SelectField>
            {filters.since && (
              <Button variant="secondary" size="sm" className="min-h-10" onClick={() => set('since', '')} aria-label={`Retirer le filtre : créés depuis le ${formatShortDate(`${filters.since}T00:00:00`)}`}>
                Depuis le {formatShortDate(`${filters.since}T00:00:00`)} ✕
              </Button>
            )}
            <Checkbox label="Assignés à moi" checked={filters.assignee === 'moi'} onChange={(e) => set('assignee', e.target.checked ? 'moi' : 'all')} className="py-2.5" />
            {filtering && (
              <Button variant="ghost" size="sm" onClick={() => update({ filters: NO_FILTER })}>
                Réinitialiser
              </Button>
            )}
          </div>

          {selectedTickets.length > 0 && (
            <section aria-label="Actions groupées" className="flex flex-wrap items-center gap-3 rounded-card border border-periwinkle bg-periwinkle-soft px-4 py-3">
              <p className="text-sm font-semibold text-navy" role="status">
                {plural(selectedTickets.length, 'ticket sélectionné', 'tickets sélectionnés')}
              </p>
              <BulkMenu
                label="Statut"
                items={STATUS_OPTIONS.map((o) => ({ label: o.label, onSelect: () => void applyPatch(selectedTickets.map((t) => t.id), { status: o.value }, `${plural(selectedTickets.length, 'ticket')} : « ${o.label} ».`) }))}
              />
              <BulkMenu
                label="Priorité"
                items={PRIORITY_OPTIONS.map((o) => ({ label: o.label, onSelect: () => void applyPatch(selectedTickets.map((t) => t.id), { priority: o.value as TicketPriority }, `${plural(selectedTickets.length, 'ticket')} : priorité « ${o.label} ».`) }))}
              />
              <BulkMenu
                label="Assigner à…"
                items={[
                  ...(me ? [{ label: 'Moi', icon: <UserPlus className="size-4" aria-hidden="true" />, onSelect: () => void applyPatch(selectedTickets.map((t) => t.id), { assignee_id: me }, `${plural(selectedTickets.length, 'ticket')} : assigné à vous.`) }] : []),
                  ...bulkMembers.filter((m) => m.id !== me).map((m) => ({ label: m.full_name || m.email, onSelect: () => void applyPatch(selectedTickets.map((t) => t.id), { assignee_id: m.id }, `${plural(selectedTickets.length, 'ticket')} : assigné à ${m.full_name || m.email}.`) })),
                  { separator: true as const },
                  { label: 'Retirer l’assignation', icon: <UserMinus className="size-4" aria-hidden="true" />, onSelect: () => void applyPatch(selectedTickets.map((t) => t.id), { assignee_id: null }, `${plural(selectedTickets.length, 'ticket')} : assignation retirée.`) },
                ]}
              />
              {selectedProjects.size > 1 && <span className="text-xs text-muted">Pour assigner à un collègue, sélectionnez des tickets d’un seul projet.</span>}
              <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setSelected(new Set())}>
                Tout désélectionner
              </Button>
            </section>
          )}

          {tickets.length === 0 && <EmptyState icon={TicketIcon} title="Aucun ticket pour l’instant" description="Les tickets de vos projets apparaîtront ici." />}
          {tickets.length > 0 && visible.length === 0 && (
            <EmptyState
              icon={TicketIcon}
              title="Aucun ticket ne correspond"
              description="Modifiez ou réinitialisez les filtres."
              action={<Button variant="secondary" onClick={() => update({ filters: NO_FILTER })}>Réinitialiser les filtres</Button>}
            />
          )}
          {visible.length > 0 && (
            <Card padding="none" className="overflow-x-auto">
              <table className="w-full min-w-[58rem] text-left text-sm">
                <caption className="sr-only">
                  Liste des tickets, {plural(visible.length, 'résultat')}, page {current} sur {pages}. Les en-têtes de colonne permettent de trier.
                </caption>
                <thead className="border-b border-line text-muted">
                  <tr>
                    <th scope="col" className="w-12 px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label="Sélectionner tous les tickets de la page"
                        checked={allOnPage}
                        ref={(el) => { if (el) el.indeterminate = someOnPage && !allOnPage }}
                        onChange={() => setSelected(allOnPage ? new Set() : new Set(pageRows.map((t) => t.id)))}
                        className="h-5 w-5 cursor-pointer rounded-[6px] border border-field accent-action"
                      />
                    </th>
                    <SortHeader label="N°" k="numero" sort={sort} onSort={toggleSort} className="w-20" />
                    <SortHeader label="Titre" k="titre" sort={sort} onSort={toggleSort} />
                    <SortHeader label="Priorité" k="priorite" sort={sort} onSort={toggleSort} />
                    <SortHeader label="Statut" k="statut" sort={sort} onSort={toggleSort} />
                    <SortHeader label="Assigné" k="assigne" sort={sort} onSort={toggleSort} />
                    <SortHeader label="Créé" k="creation" sort={sort} onSort={toggleSort} />
                    <th scope="col" className="w-12 px-2 py-3"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {pageRows.map((t) => {
                    const projectMembers = members.get(t.project_id) ?? []
                    const who = t.assignee_id ? nameOf(t.assignee_id) : null
                    const mine = t.assignee_id === me
                    const assignItems: MenuEntry[] = [
                      ...(me && !mine ? [{ label: 'M’assigner', icon: <UserPlus className="size-4" aria-hidden="true" />, onSelect: () => assign(t, me) }] : []),
                      ...(t.assignee_id ? [{ label: 'Retirer l’assignation', icon: <UserMinus className="size-4" aria-hidden="true" />, onSelect: () => assign(t, null) }] : []),
                      { separator: true },
                      ...projectMembers.map((m) => ({ label: m.full_name || m.email, checked: m.id === t.assignee_id, onSelect: () => assign(t, m.id) })),
                    ]
                    return (
                      <tr key={t.id} className={cx('align-top hover:bg-page/60', selected.has(t.id) && 'bg-periwinkle-soft/50')}>
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            aria-label={`Sélectionner le ticket n° ${t.ticket_number}`}
                            checked={selected.has(t.id)}
                            onChange={() => toggle(t.id)}
                            className="mt-0.5 h-5 w-5 cursor-pointer rounded-[6px] border border-field accent-action"
                          />
                        </td>
                        <td className="px-2 py-3 font-semibold whitespace-nowrap text-muted">#{t.ticket_number}</td>
                        <td className="min-w-[16rem] px-2 py-3">
                          <Link to={`/tickets/${t.ticket_number}`} className="font-semibold text-navy [overflow-wrap:anywhere] hover:underline">
                            {t.title}
                          </Link>
                          <span className="mt-1 flex flex-wrap items-center gap-2">
                            <span className="text-xs text-muted [overflow-wrap:anywhere]">{projectName.get(t.project_id) ?? 'Projet'}</span>
                            <SourceBadge source={t.source} />
                            <AiBadge status={t.ai_status} />
                          </span>
                        </td>
                        <td className="px-2 py-3 whitespace-nowrap">
                          <PriorityBadge priority={t.priority} />
                        </td>
                        <td className="px-2 py-3 whitespace-nowrap">
                          <Menu
                            label={`Statut du ticket n° ${t.ticket_number}`}
                            items={STATUS_OPTIONS.map((o) => ({ label: o.label, checked: o.value === t.status, onSelect: () => setStatus(t, o.value) }))}
                            align="start"
                            trigger={(props) => (
                              <button {...props} type="button" aria-label={`Statut du ticket n° ${t.ticket_number} : ${STATUS_CONFIG[t.status].label}. Modifier`} className="inline-flex min-h-9 items-center gap-1 rounded-badge hover:bg-page">
                                <StatusBadge status={t.status} />
                                <ChevronDown className="size-4 text-muted" aria-hidden="true" />
                              </button>
                            )}
                          />
                        </td>
                        <td className="px-2 py-3">
                          {who ? (
                            <Menu
                              label={`Assigné du ticket n° ${t.ticket_number}`}
                              items={assignItems}
                              align="start"
                              trigger={(props) => (
                                <button {...props} type="button" className="inline-flex min-h-9 max-w-[11rem] items-center gap-2 rounded-field px-1 hover:bg-page">
                                  <span aria-hidden="true"><Avatar name={who} /></span>
                                  <span className="truncate text-sm text-ink">{who}</span>
                                  <span className="sr-only">, assigné du ticket n° {t.ticket_number}. Modifier</span>
                                  <ChevronDown className="size-4 shrink-0 text-muted" aria-hidden="true" />
                                </button>
                              )}
                            />
                          ) : (
                            <span className="inline-flex items-center gap-1">
                              {me && (
                                <button type="button" onClick={() => assign(t, me)} aria-label={`M’assigner le ticket n° ${t.ticket_number}`} className={buttonClass('secondary', 'sm', 'min-h-9 whitespace-nowrap')}>
                                  <Plus className="size-4" aria-hidden="true" />
                                  M’assigner
                                </button>
                              )}
                              <Menu
                                label={`Assigner le ticket n° ${t.ticket_number} à une personne`}
                                items={assignItems}
                                align="start"
                                trigger={(props) => (
                                  <button {...props} type="button" aria-label={`Assigner le ticket n° ${t.ticket_number} à une personne`} className="inline-flex min-h-9 items-center rounded-field px-1.5 text-muted hover:bg-page hover:text-ink">
                                    <ChevronDown className="size-4" aria-hidden="true" />
                                  </button>
                                )}
                              />
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-3 text-xs whitespace-nowrap text-muted">{formatShortDate(t.created_at)}</td>
                        <td className="px-2 py-3">
                          <Menu
                            label={`Actions du ticket n° ${t.ticket_number}`}
                            items={[
                              { label: 'Ouvrir', icon: <ExternalLink className="size-4" aria-hidden="true" />, onSelect: () => navigate(`/tickets/${t.ticket_number}`) },
                              { label: 'Copier le lien', icon: <Link2 className="size-4" aria-hidden="true" />, onSelect: () => void copyLink(t) },
                              ...(me ? [mine ? { label: 'Me retirer l’assignation', icon: <UserMinus className="size-4" aria-hidden="true" />, onSelect: () => assign(t, null) } : { label: 'M’assigner', icon: <UserPlus className="size-4" aria-hidden="true" />, onSelect: () => assign(t, me) }] : []),
                              ...(canDelete(t) ? [{ label: 'Supprimer…', icon: <Trash2 className="size-4" aria-hidden="true" />, danger: true, onSelect: () => setDeleting(t) }] : []),
                            ]}
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </Card>
          )}

          {visible.length > PAGE_SIZE && (
            <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted" role="status">
                Tickets {(current - 1) * PAGE_SIZE + 1} à {Math.min(current * PAGE_SIZE, visible.length)} sur {visible.length}
              </p>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" disabled={current <= 1} onClick={() => update({ page: current - 1 })} aria-label="Précédent : page précédente">
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  Précédent
                </Button>
                <span className="px-2 text-sm text-ink">Page {current} sur {pages}</span>
                <Button variant="secondary" size="sm" disabled={current >= pages} onClick={() => update({ page: current + 1 })} aria-label="Suivant : page suivante">
                  Suivant
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </nav>
          )}
          {tickets.length >= 1000 && <Alert tone="warning">Seuls les 1 000 tickets les plus récents sont affichés : utilisez les filtres.</Alert>}
        </>
      )}

      {deleting && (
        <ConfirmByNumberModal
          open
          ticketNumber={deleting.ticket_number}
          title={`Supprimer le ticket n° ${deleting.ticket_number} ?`}
          confirmLabel="Supprimer"
          onClose={() => setDeleting(null)}
          onConfirm={() => remove(deleting)}
        >
          <p className="[overflow-wrap:anywhere]"><strong>{deleting.title}</strong></p>
          <p className="mt-2">Le ticket ira dans la corbeille : vous pourrez le restaurer pendant 30 jours.</p>
        </ConfirmByNumberModal>
      )}
      <SaveViewModal open={naming} existing={savedViews.map((v) => v.label)} onClose={() => setNaming(false)} onSave={(label) => { saveView(label); setNaming(false) }} />
    </div>
  )
}

function ViewButton({ label, count, active, onClick, className }: { label: string; count: number; active: boolean; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        'inline-flex min-h-10 items-center gap-2 rounded-button border px-3 text-sm font-semibold transition-colors',
        active ? 'border-action bg-action text-white' : 'border-field bg-white text-ink hover:bg-page',
        className,
      )}
    >
      {label}
      <span className={cx('rounded-badge px-2 py-0.5 text-xs font-bold', active ? 'bg-white text-navy' : 'bg-page text-muted')}>{count}</span>
    </button>
  )
}

function SortHeader({ label, k, sort, onSort, className }: { label: string; k: SortKey; sort: SortState; onSort: (k: SortKey) => void; className?: string }) {
  const active = sort.key === k
  const Icon = !active ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown
  return (
    <th scope="col" aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} className={cx('px-2 py-3 font-semibold', className)}>
      <button type="button" onClick={() => onSort(k)} className="inline-flex min-h-9 items-center gap-1.5 rounded-field px-1 font-semibold hover:text-ink" aria-label={`Trier par ${label.toLowerCase()}`}>
        {label}
        <Icon className={cx('size-4', active ? 'text-ink' : 'text-muted/70')} aria-hidden="true" />
      </button>
    </th>
  )
}

function BulkMenu({ label, items }: { label: string; items: MenuEntry[] }) {
  return (
    <Menu
      label={`${label} (actions groupées)`}
      items={items}
      align="start"
      trigger={(props) => (
        <button {...props} type="button" className={buttonClass('secondary', 'sm', 'min-h-10')}>
          {label}
          <ChevronDown className="size-4" aria-hidden="true" />
        </button>
      )}
    />
  )
}

function SaveViewModal({ open, existing, onClose, onSave }: { open: boolean; existing: string[]; onClose: () => void; onSave: (label: string) => void }) {
  const [label, setLabel] = useState('')
  const [error, setError] = useState<string | null>(null)
  const wasOpen = useRef(false)
  useEffect(() => {
    if (open && !wasOpen.current) { setLabel(''); setError(null) }
    wasOpen.current = open
  }, [open])
  const submit = (e: { preventDefault: () => void }) => {
    e.preventDefault()
    const clean = label.trim()
    if (clean.length < 2) return setError('Donnez un nom d’au moins 2 caractères.')
    if (existing.some((x) => x.toLowerCase() === clean.toLowerCase())) return setError('Une vue porte déjà ce nom.')
    onSave(clean)
  }
  return (
    <Modal title="Enregistrer cette vue" open={open} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm text-muted">La vue garde les filtres actuels. Elle est enregistrée dans ce navigateur, pour vous seul(e).</p>
        <Input label="Nom de la vue" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} error={error} autoFocus required />
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit">Enregistrer</Button>
        </div>
      </form>
    </Modal>
  )
}

