import { frenchError } from './errors'
import { plural } from './format'
import { compareBacklog } from './tickets'
import { supabase } from './supabase'
import { addDays, isWeekend, parseISODate, toISODate } from './timesheet'
import type { Sprint, SprintReport, Ticket } from '../types'

export const SPRINT_COLUMNS = 'id, project_id, name, goal, status, start_date, end_date, completed_at, report, created_at'
export const SPRINT_WEEKS = [1, 2, 3, 4] as const

/* ---------------- Noms et dates ---------------- */

/** Même règle que la base : le plus grand « Sprint N » du projet, plus un. */
export function nextSprintName(sprints: Pick<Sprint, 'name'>[]): string {
  const numbers = sprints.map((s) => Number(/^Sprint (\d{1,6})$/.exec(s.name)?.[1] ?? 0))
  return `Sprint ${Math.max(0, ...numbers) + 1}`
}

/** Un sprint commence un jour ouvré : aujourd'hui, ou lundi prochain le week-end. */
export function defaultSprintStart(today = new Date()): string {
  let d = today
  while (isWeekend(toISODate(d))) d = addDays(d, 1)
  return toISODate(d)
}

/** Fin selon la durée, ramenée au vendredi si elle tombe un week-end (lundi 18 + 2 semaines → vendredi 29). */
export function sprintEnd(start: string, weeks: number): string {
  let d = addDays(parseISODate(start), weeks * 7 - 1)
  while (isWeekend(toISODate(d))) d = addDays(d, -1)
  return toISODate(d)
}

const longDay = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric' })
const longDayMonth = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })

/** « du lundi 4 au vendredi 15 janvier » (le mois n'est répété que s'il change). */
export function sprintRangeText(start: string, end: string): string {
  const a = parseISODate(start)
  const b = parseISODate(end)
  const sameMonth = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()
  return `du ${(sameMonth ? longDay : longDayMonth).format(a)} au ${longDayMonth.format(b)}`
}

/** Jours ouvrés restants, aujourd'hui compris. */
export function sprintTimeLeft(start: string, end: string, today = toISODate(new Date())): string {
  if (today > end) return 'date de fin dépassée'
  if (today < start) return 'pas encore commencé'
  let left = 0
  for (let d = parseISODate(today); toISODate(d) <= end; d = addDays(d, 1)) if (!isWeekend(toISODate(d))) left++
  if (today === end) return 'dernier jour'
  return left === 0 ? 'se termine ce week-end' : `encore ${plural(left, 'jour ouvré', 'jours ouvrés')}`
}

/* ---------------- Chiffres ---------------- */

export interface SprintStats {
  tickets: number
  done: number
  blocked: number
  points: number
  donePoints: number
  /** Points par étape (la barre du sprint). */
  todoPoints: number
  doingPoints: number
  blockedPoints: number
  unestimated: number
  plannedMinutes: number
}

export const pointsOf = (tickets: Ticket[]) => tickets.reduce((n, t) => n + (t.issue_type === 'sous_tache' ? 0 : (t.story_points ?? 0)), 0)

/** Chiffres d'un sprint. Les sous-tâches ne comptent pas : elles sont déjà comprises dans leur parent. */
export function sprintStats(all: Ticket[], childrenOf: (id: string) => Ticket[]): SprintStats {
  const tickets = all.filter((t) => t.issue_type !== 'sous_tache')
  const by = (s: Ticket['status']) => tickets.filter((t) => t.status === s)
  const childMinutes = (t: Ticket) => childrenOf(t.id).reduce((n, c) => n + (c.estimate_minutes ?? 0), 0)
  return {
    tickets: tickets.length,
    done: by('fait').length,
    blocked: by('bloque').length,
    points: pointsOf(tickets),
    donePoints: pointsOf(by('fait')),
    todoPoints: pointsOf(by('a_faire')),
    doingPoints: pointsOf(by('en_cours')),
    blockedPoints: pointsOf(by('bloque')),
    unestimated: tickets.filter((t) => t.story_points === null).length,
    plannedMinutes: tickets.reduce((n, t) => n + (t.estimate_minutes ?? childMinutes(t)), 0),
  }
}

/* ---------------- Blocs du backlog ---------------- */

export interface BacklogBlock {
  /** « backlog », « termines » ou l'identifiant du sprint. */
  key: string
  sprint: Sprint | null
  list: Ticket[]
}

/** Ordre choisi à la main d'abord, puis priorité et date de création. */
function comparePosition(a: Ticket, b: Ticket) {
  if (a.position != null && b.position != null) return a.position - b.position
  if (a.position != null) return -1
  if (b.position != null) return 1
  return compareBacklog(a, b)
}

/** Sprint en cours, sprints planifiés, backlog, puis tickets terminés hors sprint ouvert (repliés). */
export function backlogBlocks(tickets: Ticket[], sprints: Sprint[]): BacklogBlock[] {
  const open = sprints.filter((s) => s.status !== 'termine').sort((a, b) => (a.status === 'actif' ? -1 : b.status === 'actif' ? 1 : a.created_at.localeCompare(b.created_at)))
  const inOpen = new Set(open.map((s) => s.id))
  const rest = tickets.filter((t) => !t.sprint_id || !inOpen.has(t.sprint_id))
  return [
    ...open.map((sprint) => ({ key: sprint.id, sprint, list: tickets.filter((t) => t.sprint_id === sprint.id).sort(comparePosition) })),
    { key: 'backlog', sprint: null, list: rest.filter((t) => t.status !== 'fait').sort(comparePosition) },
    { key: 'termines', sprint: null, list: rest.filter((t) => t.status === 'fait').sort((a, b) => (b.resolved_at ?? '').localeCompare(a.resolved_at ?? '')) },
  ]
}

/* ---------------- Base de données ---------------- */

const fail = (error: unknown, fallback: string) => {
  if (error) throw new Error(frenchError(error, fallback))
}

export async function createSprint(projectId: string): Promise<Sprint> {
  const { data, error } = await supabase.from('sprints').insert({ project_id: projectId }).select(SPRINT_COLUMNS).single()
  fail(error, 'Le sprint n’a pas pu être créé. Réessayez.')
  return data as unknown as Sprint
}

export interface SprintValues {
  name: string
  goal: string
  start_date: string
  end_date: string
}

export async function startSprint(id: string, v: SprintValues) {
  const { error } = await supabase.rpc('start_sprint', { p_sprint_id: id, p_name: v.name, p_goal: v.goal, p_start_date: v.start_date, p_end_date: v.end_date })
  fail(error, 'Le sprint n’a pas pu être démarré. Réessayez.')
}

export async function updateSprint(id: string, v: Partial<SprintValues>) {
  // « single » : si la base ne modifie aucune ligne (sprint terminé entre-temps), c'est une erreur, pas un succès.
  const { error } = await supabase.from('sprints').update(v).eq('id', id).select('id').single()
  fail(error, 'Le sprint n’a pas pu être modifié. Il a peut-être été terminé entre-temps.')
}

export async function deleteSprint(id: string) {
  const { error } = await supabase.from('sprints').delete().eq('id', id).select('id').single()
  fail(error, 'Le sprint n’a pas pu être supprimé. Il a peut-être été démarré entre-temps.')
}

/** `target` : « backlog », « nouveau » ou l'identifiant d'un sprint planifié. */
export async function completeSprint(id: string, target: string) {
  const { error } = await supabase.rpc('complete_sprint', { p_sprint_id: id, p_target: target })
  fail(error, 'Le sprint n’a pas pu être terminé. Réessayez.')
}

/** Tickets bloquants non terminés, par ticket bloqué du projet (numéros). */
export async function loadBlockers(projectId: string): Promise<Map<string, number[]>> {
  const { data } = await supabase
    .from('ticket_links')
    .select('target_id, source:tickets!ticket_links_source_id_fkey(ticket_number, status), target:tickets!ticket_links_target_id_fkey!inner(project_id)')
    .eq('kind', 'bloque')
    .eq('target.project_id', projectId)
  const map = new Map<string, number[]>()
  for (const l of (data ?? []) as unknown as { target_id: string; source: Pick<Ticket, 'ticket_number' | 'status'> | null }[]) {
    if (l.source && l.source.status !== 'fait') map.set(l.target_id, [...(map.get(l.target_id) ?? []), l.source.ticket_number].sort((a, b) => a - b))
  }
  return map
}

export const reportText = (r: SprintReport) => `${r.done_tickets} sur ${plural(r.total_tickets, 'ticket')} · ${r.done_points} sur ${plural(r.total_points, 'point')}`
