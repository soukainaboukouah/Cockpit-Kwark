import { ISSUE_TYPE_CONFIG, type ChipOption } from '../components/ui'
import { plural } from './format'
import { ISSUE_TYPES, STORY_POINTS, type IssueType, type Ticket } from '../types'

export const ISSUE_TYPE_OPTIONS = ISSUE_TYPES.map((value) => ({ value, label: ISSUE_TYPE_CONFIG[value].label }))
export const ISSUE_TYPE_CHIPS: ChipOption[] = ISSUE_TYPES.map((value) => ({ value, label: ISSUE_TYPE_CONFIG[value].label, selectedClass: `${ISSUE_TYPE_CONFIG[value].tone} border-current` }))

// Anciens types (avant la V2) : on les rencontre encore dans l'historique des tickets.
const OLD_LABELS: Record<string, string> = { evolution: 'Évolution', support: 'Support', autre: 'Autre' }
export const typeLabel = (t: string | null) => (t ? (ISSUE_TYPE_CONFIG[t as IssueType]?.label ?? OLD_LABELS[t] ?? t) : 'Non précisé')

/** Story points : la valeur « ? » de l'écran correspond à un champ vide en base. */
export const POINTS_CHIPS: ChipOption[] = [
  ...STORY_POINTS.map((n) => ({ value: String(n), label: String(n), ariaLabel: plural(n, 'point') })),
  { value: '?', label: '?', ariaLabel: 'À estimer' },
]
export const pointsToValue = (points: number | null) => (points === null ? '?' : String(points))
export const pointsFromValue = (value: string) => (value === '?' ? null : Number(value))
export const POINTS_HINT = 'Échelle de Fibonacci. « ? » = à estimer en équipe.'

export interface ChildProgress {
  total: number
  done: number
  points: number
  donePoints: number
}

/** Avancement d'un parent, calculé sur ses enfants directs. */
export function childProgress(children: Ticket[]): ChildProgress {
  const done = children.filter((c) => c.status === 'fait')
  const sum = (list: Ticket[]) => list.reduce((n, c) => n + (c.story_points ?? 0), 0)
  return { total: children.length, done: done.length, points: sum(children), donePoints: sum(done) }
}

/** Enfants regroupés par parent, dans l'ordre de création. */
export function groupChildren(tickets: Ticket[]): Map<string, Ticket[]> {
  const map = new Map<string, Ticket[]>()
  for (const t of [...tickets].sort((a, b) => a.ticket_number - b.ticket_number)) {
    if (t.parent_id) map.set(t.parent_id, [...(map.get(t.parent_id) ?? []), t])
  }
  return map
}

/** Ce qu'il advient des enfants quand on met leur parent à la corbeille (à dire AVANT de confirmer). */
export function trashNotice(type: IssueType, children: number): string {
  if (children === 0) return ''
  if (type === 'epic') return children > 1 ? `Ses ${children} tickets seront détachés de l’Epic, pas supprimés.` : 'Son ticket sera détaché de l’Epic, pas supprimé.'
  return children > 1 ? `Ses ${children} sous-tâches iront aussi dans la corbeille et reviendront si vous le restaurez.` : 'Sa sous-tâche ira aussi dans la corbeille et reviendra si vous le restaurez.'
}
