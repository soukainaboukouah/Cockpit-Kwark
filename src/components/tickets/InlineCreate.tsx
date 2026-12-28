import { Plus } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button, Input } from '../ui'

/**
 * Création rapide : un bouton qui s'ouvre en champ « titre puis Entrée ». Le champ reste ouvert pour en saisir
 * plusieurs de suite ; Échap le ferme et rend le focus au bouton. (Backlog, sous-tickets, Epics.)
 */
export function InlineCreate({
  idKey,
  label,
  context,
  inputLabel,
  placeholder = 'Titre du ticket, puis Entrée',
  onCreate,
}: {
  /** Rend les identifiants uniques dans la page. */
  idKey: string
  label: string
  /** Précision réservée aux lecteurs d'écran, ex. « (À faire) ». */
  context?: string
  inputLabel: string
  placeholder?: string
  /** Doit lancer une erreur (message lisible) si la création échoue. */
  onCreate: (title: string) => Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputId = `titre-${idKey}`
  const buttonId = `creer-${idKey}`
  const openedBefore = useRef(false)

  useEffect(() => {
    if (open) document.getElementById(inputId)?.focus()
    else if (openedBefore.current) document.getElementById(buttonId)?.focus()
    openedBefore.current = openedBefore.current || open
  }, [open, inputId, buttonId])

  const close = () => {
    setOpen(false)
    setTitle('')
    setError(null)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    const value = title.trim()
    if (!value) return setError('Saisissez un titre.')
    setBusy(true)
    setError(null)
    try {
      await onCreate(value)
      setTitle('')
      document.getElementById(inputId)?.focus()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Le ticket n’a pas pu être créé.')
    } finally {
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <button id={buttonId} type="button" onClick={() => setOpen(true)} className="inline-flex min-h-8 items-center gap-1.5 rounded-field px-1 text-sm font-semibold text-periwinkle-pressed hover:underline">
        <Plus className="size-4" aria-hidden="true" />
        {label}
        {context && <span className="sr-only"> {context}</span>}
      </button>
    )
  }
  return (
    <form
      onSubmit={(e) => void submit(e)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          close()
        }
      }}
      className="flex w-full flex-wrap items-start gap-2"
    >
      <Input
        id={inputId}
        label={inputLabel}
        hideLabel
        placeholder={placeholder}
        value={title}
        maxLength={200}
        error={error}
        readOnly={busy}
        onChange={(e) => setTitle(e.target.value)}
        className="min-w-0 flex-1 basis-64"
      />
      <Button type="submit" size="md" loading={busy}>
        Créer
      </Button>
      <Button type="button" variant="ghost" size="md" onClick={close}>
        Annuler
      </Button>
    </form>
  )
}
