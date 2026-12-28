import { useCallback, useEffect, useRef, useState } from 'react'
import { frenchError } from './errors'
import { supabase } from './supabase'
import { TICKET_COLUMNS } from './tickets'
import { useRealtimeRefresh } from './useRealtimeRefresh'
import type { Sprint, Ticket, TicketLink } from '../types'

export interface TicketRelations {
  /** Du plus haut au plus proche : Epic, puis ticket parent (pour une sous-tâche). */
  ancestors: Ticket[]
  children: Ticket[]
  links: TicketLink[]
  /** Epics du projet, pour choisir le rattachement. */
  epics: Ticket[]
  /** Sprints du projet, pour ranger le ticket. */
  sprints: Pick<Sprint, 'id' | 'name' | 'status'>[]
  /** Noms des projets lisibles (un lien peut mener à un autre projet). */
  projectNames: Map<string, string>
}
const EMPTY: TicketRelations = { ancestors: [], children: [], links: [], epics: [], sprints: [], projectNames: new Map() }

/** Tout ce qui entoure un ticket : parents, enfants, liens. Lu avec les droits de la personne (l'équipe seulement). */
export function useTicketRelations(ticket: Ticket | null, enabled: boolean) {
  const [relations, setRelations] = useState<TicketRelations>(EMPTY)
  const [error, setError] = useState<string | null>(null)
  const id = ticket?.id
  const parentId = ticket?.parent_id ?? null
  const projectId = ticket?.project_id
  // Une réponse lente d'un ticket précédent ne doit jamais remplacer celle du ticket affiché.
  const latest = useRef(0)

  const load = useCallback(async () => {
    const run = ++latest.current
    if (!id || !projectId || !enabled) return setRelations(EMPTY)
    const one = (ticketId: string) => supabase.from('tickets').select(TICKET_COLUMNS).eq('id', ticketId).maybeSingle()
    const [childrenRes, linksRes, epicsRes, projectsRes, sprintsRes, parentRes] = await Promise.all([
      supabase.from('tickets').select(TICKET_COLUMNS).eq('parent_id', id).order('ticket_number'),
      supabase
        .from('ticket_links')
        .select(`id, kind, source:tickets!ticket_links_source_id_fkey(${TICKET_COLUMNS}), target:tickets!ticket_links_target_id_fkey(${TICKET_COLUMNS})`)
        .or(`source_id.eq.${id},target_id.eq.${id}`),
      supabase.from('tickets').select(TICKET_COLUMNS).eq('project_id', projectId).eq('issue_type', 'epic').order('ticket_number'),
      supabase.from('projects').select('id, name'),
      supabase.from('sprints').select('id, name, status').eq('project_id', projectId).order('created_at'),
      parentId ? one(parentId) : null,
    ])
    const parent = (parentRes?.data as unknown as Ticket | null) ?? null
    const grandRes = parent?.parent_id ? await one(parent.parent_id) : null
    if (run !== latest.current) return
    const failure = childrenRes.error ?? linksRes.error ?? epicsRes.error ?? projectsRes.error ?? sprintsRes.error ?? parentRes?.error ?? grandRes?.error
    if (failure) return setError(frenchError(failure, 'Impossible de charger les sous-tickets et les liens.'))
    setError(null)
    setRelations({
      ancestors: [grandRes?.data as unknown as Ticket | null, parent].filter((t): t is Ticket => !!t),
      children: childrenRes.data as unknown as Ticket[],
      links: (linksRes.data as unknown as TicketLink[]).filter((l) => l.source && l.target),
      epics: epicsRes.data as unknown as Ticket[],
      sprints: sprintsRes.data as TicketRelations['sprints'],
      projectNames: new Map((projectsRes.data as { id: string; name: string }[]).map((p) => [p.id, p.name])),
    })
  }, [id, projectId, parentId, enabled])

  useEffect(() => {
    void load()
  }, [load])
  useRealtimeRefresh(`relations-${id ?? 'aucun'}`, ['tickets', 'ticket_links', 'sprints'], () => void load())

  return { ...relations, error, reload: load }
}
