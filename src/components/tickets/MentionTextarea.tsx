import { useEffect, useId, useLayoutEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent, type RefObject } from 'react'
import { matchPeople, mentionQuery, type Mentionable } from '../../lib/mentions'
import { ROLE_LABELS } from '../../lib/roles'
import type { Role } from '../../types'
import { Avatar, Textarea, cx } from '../ui'

/**
 * Champ de texte où « @ » propose les personnes de l'équipe.
 * Clavier : flèches pour choisir, Entrée ou Tab pour insérer, Échap pour fermer la liste. Sans personne à proposer
 * (`people` vide), c'est un champ de texte ordinaire.
 */
export function MentionTextarea({
  id,
  label,
  hideLabel,
  rows,
  value,
  onChange,
  onSubmit,
  onPaste,
  people,
  error,
  hint,
  areaRef,
}: {
  id?: string
  label: string
  hideLabel?: boolean
  rows?: number
  value: string
  onChange: (value: string) => void
  /** Ctrl ou Cmd + Entrée. */
  onSubmit?: () => void
  onPaste?: (e: ClipboardEvent<HTMLTextAreaElement>) => void
  people: Mentionable[]
  error?: string
  hint?: string
  areaRef?: RefObject<HTMLTextAreaElement | null>
}) {
  const ownRef = useRef<HTMLTextAreaElement>(null)
  const area = areaRef ?? ownRef
  const listId = useId()
  const [caret, setCaret] = useState<number | null>(null)
  const [closedAt, setClosedAt] = useState<number | null>(null)
  const [active, setActive] = useState(0)
  const nextCaret = useRef<number | null>(null)

  const current = caret === null || people.length === 0 ? null : mentionQuery(value, caret)
  const matches = current && current.start !== closedAt ? matchPeople(people, current.query) : []
  const open = matches.length > 0
  const index = Math.min(active, matches.length - 1)

  useEffect(() => setActive(0), [current?.query, current?.start])
  // Après une insertion, le curseur se place juste derrière le nom.
  useLayoutEffect(() => {
    if (nextCaret.current === null) return
    area.current?.focus()
    area.current?.setSelectionRange(nextCaret.current, nextCaret.current)
    setCaret(nextCaret.current)
    nextCaret.current = null
  }, [value, area])

  const pick = (p: Mentionable) => {
    if (!current || caret === null) return
    const after = value.slice(caret)
    const inserted = `@${p.name}${/^\s/.test(after) ? '' : ' '}`
    nextCaret.current = current.start + p.name.length + 2
    setClosedAt(current.start)
    onChange(value.slice(0, current.start) + inserted + after)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      return onSubmit?.()
    }
    if (!open) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((index + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length)
    } else if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {
      e.preventDefault()
      pick(matches[index])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      setClosedAt(current!.start)
    }
  }

  return (
    <div className="relative">
      <Textarea
        ref={area}
        id={id}
        label={label}
        hideLabel={hideLabel}
        rows={rows}
        value={value}
        error={error}
        hint={hint}
        onPaste={onPaste}
        onChange={(e) => {
          setCaret(e.target.selectionStart)
          if (closedAt !== null && e.target.value[closedAt] !== '@') setClosedAt(null)
          onChange(e.target.value)
        }}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
        onBlur={() => setCaret(null)}
        onKeyDown={onKeyDown}
        aria-autocomplete={people.length > 0 ? 'list' : undefined}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${index}` : undefined}
      />
      {open && (
        <ul id={listId} role="listbox" aria-label="Personnes à mentionner" className="absolute top-full left-0 z-30 mt-1 w-72 max-w-full rounded-xl border border-line bg-surface p-1.5 shadow-popover">
          {matches.map((p, i) => (
            <li
              key={p.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === index}
              // Au clic, le champ garde le focus (sinon la liste se fermerait avant l'insertion).
              onPointerDown={(e) => {
                e.preventDefault()
                pick(p)
              }}
              onPointerMove={() => setActive(i)}
              className={cx('flex min-h-11 cursor-pointer items-center gap-2 rounded-field px-2 py-1.5 text-sm', i === index && 'bg-periwinkle-soft')}
            >
              <Avatar name={p.name} size={28} />
              <span className="min-w-0">
                <span className="block truncate font-semibold text-heading">{p.name}</span>
                <span className="block text-xs text-muted">{ROLE_LABELS[p.role as Role] ?? p.role}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <span className="sr-only" role="status">
        {open ? `${matches.length} ${matches.length > 1 ? 'personnes proposées' : 'personne proposée'}. Flèches pour choisir, Entrée pour insérer.` : ''}
      </span>
    </div>
  )
}
