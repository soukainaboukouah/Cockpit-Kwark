import { useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { Alert, AuthCard, Button, Input, Loader } from '../components/ui'
import { supabase } from '../lib/supabase'
import { frenchError } from '../lib/errors'
import { KWARK_DOMAIN, PASSWORD_MIN_LENGTH, validateKwarkEmail, validatePassword } from '../lib/validation'

type FieldErrors = { fullName?: string; email?: string; password?: string; confirmation?: string }

/**
 * Inscription en libre-service, réservée aux adresses @kwark.education.
 * Le compte est créé avec le rôle « collaborateur » (par défaut, côté base) et
 * reste inutilisable tant que l'adresse n'est pas confirmée par e-mail.
 * La règle du domaine est vérifiée ici ET par le trigger de la base (dernier rempart).
 */
export function SignupPage() {
  const { session, loading } = useAuth()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)

  if (loading && !submitting) return <Loader fullPage />
  if (session && !submitting) return <Navigate to="/" replace />

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    const next: FieldErrors = {}
    if (fullName.trim().length < 2) next.fullName = 'Indiquez votre nom complet.'
    const emailError = validateKwarkEmail(email)
    if (emailError) next.email = emailError
    const passwordError = validatePassword(password, confirmation)
    if (passwordError) {
      if (password.length < PASSWORD_MIN_LENGTH) next.password = passwordError
      else next.confirmation = passwordError
    }
    setErrors(next)
    if (Object.keys(next).length > 0) return

    setSubmitting(true)
    const cleanEmail = email.trim().toLowerCase()
    const { error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: { full_name: fullName.trim() },
        emailRedirectTo: `${window.location.origin}/connexion`,
      },
    })
    setSubmitting(false)
    if (error) return setFormError(frenchError(error, 'L’inscription a échoué. Réessayez dans un instant.'))
    setSentTo(cleanEmail)
  }

  return (
    <AuthCard
      title="Créer mon compte"
      subtitle={`Réservé aux équipes de Kwark Éducation : seules les adresses ${KWARK_DOMAIN} sont acceptées.`}
    >
      {sentTo ? (
        <div className="space-y-4">
          <Alert tone="success">
            Un e-mail de confirmation vient d’être envoyé à <strong className="[overflow-wrap:anywhere]">{sentTo}</strong>.
            Cliquez sur le lien qu’il contient pour activer votre compte. Pensez à vérifier vos courriers indésirables.
          </Alert>
          <p className="text-sm text-muted">
            Votre compte démarre avec l’accès « Collaborateur » (Helpdesk, Mes demandes, Ma feuille de temps). Une
            super admin peut ensuite élargir vos droits.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <Input
            label="Nom complet"
            autoComplete="name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            error={errors.fullName}
            required
          />
          <Input
            label="Adresse e-mail"
            type="email"
            autoComplete="email"
            placeholder={`prenom.nom${KWARK_DOMAIN}`}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={errors.email}
            required
          />
          <Input
            label="Mot de passe"
            type="password"
            autoComplete="new-password"
            hint={`Au moins ${PASSWORD_MIN_LENGTH} caractères.`}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={errors.password}
            required
          />
          <Input
            label="Confirmer le mot de passe"
            type="password"
            autoComplete="new-password"
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
            error={errors.confirmation}
            required
          />
          {formError && <Alert tone="error">{formError}</Alert>}
          <Button type="submit" loading={submitting} className="w-full">
            {submitting ? 'Création…' : 'Créer mon compte'}
          </Button>
        </form>
      )}
      <div className="mt-6 text-center text-sm">
        <Link to="/connexion" className="font-medium text-periwinkle-pressed hover:underline">
          ← Retour à la connexion
        </Link>
      </div>
    </AuthCard>
  )
}
