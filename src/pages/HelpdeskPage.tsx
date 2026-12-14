import { CheckCircle2 } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Button, Card, Checkbox, Input, Loader, PageHeader, SelectField, Textarea } from '../components/ui'
import { useAuth } from '../auth/AuthProvider'
import { fetchHelpdeskProjects, submitHelpdeskRequest, type HelpdeskProject } from '../lib/helpdesk'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type Errors = Partial<Record<'project' | 'name' | 'email' | 'title' | 'consent', string>>

/** Formulaire du helpdesk : public (sans compte) ou, une fois connecté(e), avec nom et e-mail pré-remplis. */
export function HelpdeskPage() {
  const { profile } = useAuth()
  const connected = !!profile

  const [projects, setProjects] = useState<HelpdeskProject[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [projectId, setProjectId] = useState('')
  const [name, setName] = useState(profile?.full_name ?? '')
  const [email, setEmail] = useState(profile?.email ?? '')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [consent, setConsent] = useState(false)
  const [website, setWebsite] = useState('') // champ piège
  const [errors, setErrors] = useState<Errors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState<{ number: number | null } | null>(null)

  const loadProjects = () => {
    setLoading(true)
    setLoadError(null)
    fetchHelpdeskProjects()
      .then(setProjects)
      .catch((e: Error) => setLoadError(e.message))
      .finally(() => setLoading(false))
  }
  useEffect(loadProjects, [])

  // Le profil arrive parfois après l'affichage de la page : on pré-remplit à ce moment-là.
  useEffect(() => {
    if (profile) {
      setName(profile.full_name || '')
      setEmail(profile.email)
    }
  }, [profile])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    const next: Errors = {}
    if (!projectId) next.project = 'Choisissez le projet concerné.'
    if (!name.trim()) next.name = 'Indiquez votre nom.'
    if (!EMAIL_RE.test(email.trim())) next.email = 'Indiquez une adresse e-mail valide.'
    if (!title.trim()) next.title = 'Donnez un titre à votre demande.'
    if (!consent) next.consent = 'Vous devez accepter pour envoyer votre demande.'
    setErrors(next)
    if (Object.keys(next).length > 0) return

    setSending(true)
    try {
      const number = await submitHelpdeskRequest({
        project_id: projectId,
        name: name.trim(),
        email: email.trim(),
        title: title.trim(),
        description: description.trim(),
        consent,
        website,
      })
      setSent({ number })
    } catch (err) {
      setFormError((err as Error).message)
    } finally {
      setSending(false)
    }
  }

  const reset = () => {
    setSent(null)
    setTitle('')
    setDescription('')
    setConsent(false)
    setProjectId('')
  }

  if (sent) {
    return (
      <Card padding="lg" className="text-center">
        <CheckCircle2 className="mx-auto h-12 w-12 text-success-ink" aria-hidden="true" />
        <h1 className="mt-4 text-2xl">Votre demande a bien été envoyée</h1>
        {sent.number !== null && (
          <p className="mt-3 text-sm text-muted" role="status">
            Numéro de votre demande
            <span className="mt-1 block text-4xl font-extrabold tracking-tight text-navy">#{sent.number}</span>
          </p>
        )}
        <p className="mt-4 text-sm text-muted">
          {sent.number !== null && 'Conservez ce numéro pour tout échange. '}
          L’équipe a été prévenue et vous répondra par e-mail.
        </p>
        <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button variant="secondary" onClick={reset}>
            Envoyer une autre demande
          </Button>
          {connected && (
            <Link to="/mes-demandes" className="text-sm font-semibold text-periwinkle-pressed underline-offset-2 hover:underline">
              Voir mes demandes
            </Link>
          )}
        </div>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      {connected ? (
        <PageHeader title="Helpdesk" description="Une question, un problème ? Décrivez-le : l’équipe du projet est prévenue tout de suite." />
      ) : (
        <header>
          <h1 className="text-3xl">Helpdesk</h1>
          <p className="mt-1.5 text-sm text-muted">Une question, un problème ? Décrivez-le : l’équipe du projet est prévenue tout de suite.</p>
        </header>
      )}

      {loading && <Loader label="Chargement du formulaire…" />}
      {loadError && (
        <div className="space-y-3">
          <Alert tone="error">{loadError}</Alert>
          <Button variant="secondary" onClick={loadProjects}>
            Réessayer
          </Button>
        </div>
      )}

      {!loading && !loadError && projects.length === 0 && (
        <Alert tone="warning">Aucun projet n’accepte de demandes pour le moment. Réessayez plus tard.</Alert>
      )}

      {!loading && !loadError && projects.length > 0 && (
        <Card padding="lg">
          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            {formError && <Alert tone="error">{formError}</Alert>}

            <SelectField label="Projet concerné" value={projectId} error={errors.project} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">Choisissez un projet…</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </SelectField>

            <div className="grid gap-5 sm:grid-cols-2">
              <Input
                label="Votre nom"
                value={name}
                error={errors.name}
                readOnly={connected && !!profile?.full_name}
                autoComplete="name"
                maxLength={100}
                onChange={(e) => setName(e.target.value)}
              />
              <Input
                label="Votre adresse e-mail"
                type="email"
                value={email}
                error={errors.email}
                readOnly={connected}
                autoComplete="email"
                maxLength={254}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            {connected && <p className="-mt-2 text-xs text-muted">Vous êtes connecté(e) : vos coordonnées sont pré-remplies et votre demande apparaîtra dans « Mes demandes ».</p>}

            <Input label="Titre de la demande" value={title} error={errors.title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
            <Textarea
              label="Description"
              rows={6}
              value={description}
              maxLength={10000}
              hint="Optionnel : ce que vous avez essayé, ce que vous attendiez, une capture ou un lien utile."
              onChange={(e) => setDescription(e.target.value)}
            />

            {/* Champ piège : invisible pour les personnes, un robot le remplit. */}
            <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <label>
                Ne pas remplir
                <input type="text" name="hp_field" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
              </label>
            </div>

            <Checkbox
              checked={consent}
              error={errors.consent}
              onChange={(e) => setConsent(e.target.checked)}
              label={
                <>
                  J’accepte que mes données soient utilisées pour traiter ma demande.{' '}
                  <Link to="/mentions-rgpd" target="_blank" rel="noopener" className="font-semibold text-periwinkle-pressed underline">
                    Mention RGPD
                  </Link>
                </>
              }
            />

            <Button type="submit" loading={sending} className="w-full sm:w-auto">
              Envoyer ma demande
            </Button>
          </form>
        </Card>
      )}
    </div>
  )
}
