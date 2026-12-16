import { useRef, useState, type FormEvent } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { frenchError } from '../../lib/errors'
import { supabase } from '../../lib/supabase'
import { formatTotal, parseDuration, toISODate } from '../../lib/timesheet'
import { Alert, Button, Input, Popover, useToast, DatePicker } from '../ui'
import { Clock } from 'lucide-react'

/**
 * « Saisir du temps » depuis la fiche : une ligne d'heures pour MOI, sur ce ticket. Si j'ai déjà des heures ce jour-là
 * sur ce ticket, la durée s'ajoute (une seule ligne par personne, jour et ticket : règle de la feuille de temps).
 */
export function LogTimePopover({ ticketId, projectId, ticketNumber, onLogged }: { ticketId: string; projectId: string; ticketNumber: number; onLogged: () => void }) {
  const { profile } = useAuth()
  const toast = useToast()
  const anchor = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [date, setDate] = useState(() => toISODate(new Date()))
  const [duration, setDuration] = useState('')
  const [comment, setComment] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const close = () => {
    setOpen(false)
    setError(null)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!profile || saving) return
    if (!date) return setError('Choisissez une date.')
    const parsed = parseDuration(duration)
    if (parsed.error !== undefined) return setError(parsed.error)
    if (parsed.minutes === 0) return setError('Indiquez une durée, par exemple 1,5 ou 1h30.')
    setSaving(true)
    setError(null)
    const { data: existing, error: readError } = await supabase
      .from('time_entries')
      .select('id, duration_minutes, comment')
      .eq('user_id', profile.id)
      .eq('work_date', date)
      .eq('ticket_id', ticketId)
      .order('created_at') // plusieurs saisies possibles le même jour : on complète la plus ancienne
      .limit(1)
      .maybeSingle()
    if (readError) {
      setSaving(false)
      return setError(frenchError(readError, 'Vos heures n’ont pas pu être enregistrées. Réessayez.'))
    }
    const note = comment.trim()
    const failure = existing
      ? (
          await supabase
            .from('time_entries')
            .update({ duration_minutes: existing.duration_minutes + parsed.minutes, comment: [existing.comment, note].filter(Boolean).join(' · ').slice(0, 500) })
            .eq('id', existing.id)
        ).error
      : (await supabase.from('time_entries').insert({ project_id: projectId, ticket_id: ticketId, work_date: date, duration_minutes: parsed.minutes, comment: note })).error
    setSaving(false)
    if (failure) return setError(frenchError(failure, 'Vos heures n’ont pas pu être enregistrées. Réessayez.'))
    toast.success(`${formatTotal(parsed.minutes)} saisies sur le ticket n° ${ticketNumber}.`)
    setDuration('')
    setComment('')
    close()
    onLogged()
  }

  return (
    <>
      <Button ref={anchor} variant="secondary" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Clock className="size-4" aria-hidden="true" />
        Saisir du temps
      </Button>
      <Popover open={open} onClose={close} anchorRef={anchor} label="Saisir du temps sur ce ticket" className="w-80">
        <form onSubmit={submit} className="space-y-3" noValidate>
          <DatePicker label="Date" inline value={date} onChange={setDate} />
          <Input label="Durée" value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="1,5 ou 1h30" hint="Par pas de 15 minutes." inputMode="decimal" autoComplete="off" />
          <Input label="Commentaire (facultatif)" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={200} autoComplete="off" />
          {error && <Alert tone="error">{error}</Alert>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close}>Annuler</Button>
            <Button type="submit" loading={saving}>Enregistrer</Button>
          </div>
        </form>
      </Popover>
    </>
  )
}
