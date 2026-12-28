import { ListChecks } from 'lucide-react'
import { plural } from '../../lib/format'
import type { ChildProgress } from '../../lib/issueTypes'
import type { Ticket } from '../../types'

/** Rattachement d'un ticket sur une carte ou une ligne : le nom de son Epic, ou le numéro du parent d'une sous-tâche. */
export function EpicTag({ parent }: { parent: Ticket | null }) {
  if (!parent) return null
  if (parent.issue_type !== 'epic') return <span className="text-xs text-muted">de #{parent.ticket_number}</span>
  return (
    <span className="relative inline-block max-w-44 truncate rounded-md bg-epic-soft px-1.5 py-0.5 text-[11px] leading-4 font-semibold text-epic-ink" title={`Epic : ${parent.title}`}>
      <span className="sr-only">Epic : </span>
      {parent.title}
    </span>
  )
}

/** « 2/3 » : sous-tâches terminées, seulement si le ticket en a. */
export function SubtaskCount({ progress }: { progress: ChildProgress | null }) {
  if (!progress || progress.total === 0) return null
  const text = `${progress.done} sur ${plural(progress.total, 'sous-tâche')} ${progress.done > 1 ? 'terminées' : 'terminée'}`
  return (
    <span title={text} className="relative inline-flex items-center gap-1 text-xs font-semibold text-muted tabular-nums">
      <ListChecks className="size-3.5" aria-hidden="true" />
      <span aria-hidden="true">
        {progress.done}/{progress.total}
      </span>
      <span className="sr-only">{text}</span>
    </span>
  )
}
