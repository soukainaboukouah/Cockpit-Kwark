import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Alert, Button, Input, Modal } from '../ui'

/**
 * Confirmation d'une action grave : il faut taper le numéro du ticket pour activer le bouton.
 * (Un clic distrait ne suffit pas ; le numéro rappelle exactement quel ticket est concerné.)
 */
export function ConfirmByNumberModal({
  open,
  ticketNumber,
  title,
  confirmLabel,
  children,
  onConfirm,
  onClose,
}: {
  open: boolean
  ticketNumber: number
  title: string
  confirmLabel: string
  children: ReactNode
  /** Doit lancer une erreur (message lisible) si l'action échoue. */
  onConfirm: () => Promise<void>
  onClose: () => void
}) {
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const wasOpen = useRef(false)
  useEffect(() => {
    if (open && !wasOpen.current) {
      setTyped('')
      setError(null)
    }
    wasOpen.current = open
  }, [open])

  const ok = typed.trim().replace('#', '') === String(ticketNumber)
  const close = () => !busy && onClose()
  const submit = async (e: { preventDefault: () => void }) => {
    e.preventDefault()
    if (!ok || busy) return
    setBusy(true)
    setError(null)
    try {
      await onConfirm()
      setBusy(false)
      onClose()
    } catch (err) {
      setBusy(false)
      setError(err instanceof Error ? err.message : 'L’action a échoué. Réessayez.')
    }
  }

  return (
    <Modal title={title} open={open} onClose={close}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="text-sm text-ink">{children}</div>
        <Input
          label={`Pour confirmer, tapez le numéro du ticket : ${ticketNumber}`}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          required
        />
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={close} disabled={busy}>
            Annuler
          </Button>
          <Button type="submit" variant="danger" disabled={!ok} loading={busy}>
            {confirmLabel}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
