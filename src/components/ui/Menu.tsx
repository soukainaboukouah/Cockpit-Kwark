import { MoreHorizontal } from 'lucide-react'
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { cx } from './cx'
import { useAnchoredPosition, useOutsidePress, type FloatingAlign } from './floating'

export interface MenuAction {
  label: string
  icon?: ReactNode
  onSelect: () => void
  /** Action destructrice : toujours placée en dernier, après un séparateur, en rouge. */
  danger?: boolean
  disabled?: boolean
  /** Défini (vrai ou faux) = choix unique dans une liste (statut, assigné…) ; vrai = choix actuel. */
  checked?: boolean
}
export type MenuEntry = MenuAction | { separator: true }

/** Propriétés à poser sur le bouton qui ouvre le menu. */
export interface MenuTriggerProps {
  ref: RefObject<HTMLButtonElement | null>
  id: string
  onClick: () => void
  onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => void
  'aria-haspopup': 'menu'
  'aria-expanded': boolean
  'aria-controls': string | undefined
}

const isSeparator = (e: MenuEntry): e is { separator: true } => 'separator' in e

/**
 * Règle de l'interface : l'action dangereuse est toujours en dernier, après un séparateur.
 * On la garantit ici, quel que soit l'ordre donné par l'écran qui utilise le menu.
 */
export function normalizeMenu(entries: MenuEntry[]): MenuEntry[] {
  const normal: MenuEntry[] = []
  const danger: MenuAction[] = []
  for (const e of entries) {
    if (!isSeparator(e) && e.danger) danger.push(e)
    else normal.push(e)
  }
  const trimmed: MenuEntry[] = []
  for (const e of normal) {
    if (isSeparator(e) && (trimmed.length === 0 || isSeparator(trimmed[trimmed.length - 1]))) continue
    trimmed.push(e)
  }
  while (trimmed.length > 0 && isSeparator(trimmed[trimmed.length - 1])) trimmed.pop()
  if (danger.length === 0) return trimmed
  return trimmed.length > 0 ? [...trimmed, { separator: true }, ...danger] : danger
}

/**
 * Menu déroulant (« ⋯ », statut, assigné…). Clavier : Entrée, Espace ou flèche bas ouvrent ;
 * flèches, Début, Fin et la première lettre d'une action naviguent ; Échap ferme et rend le focus
 * au bouton ; Tab ferme. Il s'affiche dans la page (pas dans le tableau qui défile) pour ne jamais être coupé.
 */
export function Menu({
  items,
  label,
  trigger,
  align = 'end',
  matchWidth = false,
  className,
}: {
  items: MenuEntry[]
  /** Nom du menu pour les lecteurs d'écran, ex. « Actions du ticket #1628 ». */
  label: string
  /** Bouton personnalisé (statut, assigné…). Par défaut : bouton « ⋯ » avec `label` comme nom. */
  trigger?: (props: MenuTriggerProps, open: boolean) => ReactNode
  align?: FloatingAlign
  /** La liste est au moins aussi large que le bouton (liste de choix d'un formulaire). */
  matchWidth?: boolean
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [initial, setInitial] = useState<'first' | 'last'>('first')
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([])
  const typed = useRef({ text: '', timer: 0 })
  const menuId = useId()
  const triggerId = useId()

  const entries = useMemo(() => normalizeMenu(items), [items])
  const pos = useAnchoredPosition(open, triggerRef, menuRef, align)
  useOutsidePress(open, [triggerRef, menuRef], () => setOpen(false))

  const actionIndexes = entries.map((e, i) => (!isSeparator(e) && !e.disabled ? i : -1)).filter((i) => i >= 0)

  const close = (returnFocus: boolean) => {
    setOpen(false)
    if (returnFocus) triggerRef.current?.focus()
  }

  // À l'ouverture, le focus va sur le choix actuel, sinon sur la première (ou dernière) action.
  useEffect(() => {
    if (!open) return
    const checked = entries.findIndex((e) => !isSeparator(e) && e.checked === true && !e.disabled)
    const target = initial === 'last' ? actionIndexes[actionIndexes.length - 1] : checked >= 0 ? checked : actionIndexes[0]
    itemRefs.current[target]?.focus()
  }, [open])

  const focusAt = (position: number) => {
    const idx = actionIndexes[(position + actionIndexes.length) % actionIndexes.length]
    itemRefs.current[idx]?.focus()
  }

  const onMenuKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const current = actionIndexes.indexOf(itemRefs.current.findIndex((el) => el === document.activeElement))
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        focusAt(current + 1)
        break
      case 'ArrowUp':
        e.preventDefault()
        focusAt(current < 0 ? -1 : current - 1)
        break
      case 'Home':
        e.preventDefault()
        focusAt(0)
        break
      case 'End':
        e.preventDefault()
        focusAt(-1)
        break
      case 'Escape':
        e.preventDefault()
        e.stopPropagation()
        close(true)
        break
      case 'Tab':
        e.preventDefault()
        close(true)
        break
      default:
        // Première lettre : va à la prochaine action qui commence par ces lettres.
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' ') {
          window.clearTimeout(typed.current.timer)
          typed.current.text += e.key.toLowerCase()
          typed.current.timer = window.setTimeout(() => (typed.current.text = ''), 600)
          const start = current + 1
          for (let k = 0; k < actionIndexes.length; k++) {
            const pos2 = (start + k) % actionIndexes.length
            const entry = entries[actionIndexes[pos2]]
            if (!isSeparator(entry) && entry.label.toLowerCase().startsWith(typed.current.text)) {
              focusAt(pos2)
              break
            }
          }
        }
    }
  }

  const triggerProps: MenuTriggerProps = {
    ref: triggerRef,
    id: triggerId,
    onClick: () => {
      setInitial('first')
      setOpen((o) => !o)
    },
    onKeyDown: (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        setInitial(e.key === 'ArrowUp' ? 'last' : 'first')
        setOpen(true)
      }
    },
    'aria-haspopup': 'menu',
    'aria-expanded': open,
    'aria-controls': open ? menuId : undefined,
  }

  const select = (action: MenuAction) => {
    // On rend d'abord le focus au bouton : une fenêtre ouverte par l'action y reviendra à sa fermeture.
    close(true)
    action.onSelect()
  }

  return (
    <>
      {trigger ? (
        trigger(triggerProps, open)
      ) : (
        <button
          {...triggerProps}
          type="button"
          aria-label={label}
          className={cx(
            'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-field text-muted hover:bg-periwinkle-soft hover:text-ink aria-expanded:bg-periwinkle-soft aria-expanded:text-ink',
            className,
          )}
        >
          <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
        </button>
      )}
      {open &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={label}
            onKeyDown={onMenuKeyDown}
            style={{ top: pos.top, left: pos.left, minWidth: matchWidth ? triggerRef.current?.offsetWidth : undefined }}
            className="fixed z-60 max-h-[calc(100dvh-1rem)] min-w-52 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-line bg-surface p-1.5 shadow-popover"
          >
            {entries.map((entry, i) => {
              if (isSeparator(entry)) return <div key={`sep-${i}`} role="separator" className="my-1.5 h-px bg-line" />
              const radio = entry.checked !== undefined
              return (
                <button
                  key={`${entry.label}-${i}`}
                  ref={(el) => {
                    itemRefs.current[i] = el
                  }}
                  type="button"
                  role={radio ? 'menuitemradio' : 'menuitem'}
                  aria-checked={radio ? entry.checked : undefined}
                  disabled={entry.disabled}
                  tabIndex={-1}
                  onClick={() => select(entry)}
                  className={cx(
                    'flex min-h-9.5 w-full items-center gap-2.5 rounded-field px-3 text-left text-sm font-medium focus-visible:outline-offset-[-2px] disabled:cursor-not-allowed disabled:opacity-50',
                    entry.danger
                      ? 'text-danger-ink hover:bg-danger-soft focus:bg-danger-soft'
                      : 'text-ink hover:bg-periwinkle-soft focus:bg-periwinkle-soft',
                    radio && entry.checked && 'font-bold',
                  )}
                >
                  {entry.icon && <span className="flex h-4 w-4 shrink-0 items-center justify-center">{entry.icon}</span>}
                  <span className="min-w-0 flex-1 break-words">{entry.label}</span>
                  {radio && entry.checked && (
                    <span aria-hidden="true" className="text-periwinkle-pressed">
                      ✓
                    </span>
                  )}
                </button>
              )
            })}
          </div>,
          document.body,
        )}
    </>
  )
}
