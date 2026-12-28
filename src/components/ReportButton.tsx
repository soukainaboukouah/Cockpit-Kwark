import { Flag } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { frenchError } from '../lib/errors'
import { supabase } from '../lib/supabase'
import { Button, Drawer, Select, Textarea, useToast, type SelectOption } from './ui'

const KINDS: SelectOption[] = [
  { value: 'bug', label: 'Bug : quelque chose ne marche pas' },
  { value: 'donnee', label: 'Donnée manquante ou fausse' },
  { value: 'fonctionnalite', label: 'Fonctionnalité manquante' },
  { value: 'idee', label: 'Idée d’amélioration' },
]

/**
 * Bouton flottant « Signaler » (toutes les pages connectées) : un panneau avec le type de retour, une description et la page
 * en cours (remplie automatiquement). Le retour devient un ticket du projet interne « KBoard · Retours plateforme »,
 * que seules les super admins lisent. Tous les rôles peuvent signaler, y compris un collaborateur.
 */
export function ReportButton() {
  const location = useLocation()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState('bug')
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const page = location.pathname + location.search

  const close = () => {
    if (sending) return
    setOpen(false)
    setError(null)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!description.trim()) return setError('Décrivez ce que vous avez constaté ou ce que vous aimeriez.')
    setSending(true)
    setError(null)
    const { data, error: rpcError } = await supabase.rpc('report_platform_issue', { p_kind: kind, p_description: description.trim(), p_page: page })
    setSending(false)
    if (rpcError) return setError(frenchError(rpcError, 'Votre retour n’a pas pu être envoyé. Réessayez dans un instant.'))
    toast.success(`Merci ! Votre retour a été transmis à l’équipe (n° ${data}).`)
    setDescription('')
    setKind('bug')
    setOpen(false)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="fixed right-4 bottom-4 z-30 inline-flex min-h-11 items-center gap-2 rounded-badge bg-floating px-4 text-sm font-semibold text-white shadow-dialog hover:bg-navy-active sm:right-6 sm:bottom-6"
      >
        <Flag className="size-4" aria-hidden="true" />
        Signaler
      </button>
      <Drawer
        open={open}
        onClose={close}
        title="Signaler un problème ou une idée"
        subtitle="Votre retour arrive directement à l’équipe qui fait évoluer KBoard."
        footer={
          <>
            <Button variant="secondary" onClick={close} disabled={sending}>
              Annuler
            </Button>
            <Button type="submit" form="signaler-form" loading={sending}>
              Envoyer
            </Button>
          </>
        }
      >
        <form id="signaler-form" onSubmit={(e) => void submit(e)} className="space-y-5" noValidate>
          <Select label="Type de retour" value={kind} onChange={setKind} options={KINDS} />
          <Textarea
            label="Description"
            rows={6}
            maxLength={5000}
            value={description}
            error={error}
            hint="Que s’est-il passé ? Qu’attendiez-vous ?"
            onChange={(e) => setDescription(e.target.value)}
          />
          <div>
            <p className="text-sm font-semibold text-heading">Page concernée</p>
            <p className="mt-1 rounded-field border border-line bg-page px-3 py-2 text-sm text-muted [overflow-wrap:anywhere]">{page}</p>
          </div>
        </form>
      </Drawer>
    </>
  )
}
