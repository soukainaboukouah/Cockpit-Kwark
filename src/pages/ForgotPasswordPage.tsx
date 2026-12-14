import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Alert, AuthCard, Button, TextField } from '../components/ui'
import { supabase } from '../lib/supabase'
import { frenchError } from '../lib/errors'
import { KWARK_DOMAIN, validateKwarkEmail } from '../lib/validation'

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const emailError = validateKwarkEmail(email)
    if (emailError) return setError(emailError)

    setSubmitting(true)
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${window.location.origin}/choix-mot-de-passe`,
    })
    setSubmitting(false)
    if (resetError) return setError(frenchError(resetError, 'L’envoi de l’e-mail a échoué. Réessayez.'))
    setSent(true)
  }

  return (
    <AuthCard
      title="Mot de passe oublié"
      subtitle="Indiquez votre adresse : nous vous enverrons un lien pour choisir un nouveau mot de passe."
    >
      {sent ? (
        <Alert tone="success">
          Si un compte existe pour <strong>{email.trim().toLowerCase()}</strong>, un e-mail vient d’être envoyé.
          Pensez à vérifier vos courriers indésirables. Le lien est valable 1 heure.
        </Alert>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <TextField
            label="Adresse e-mail"
            type="email"
            autoComplete="email"
            placeholder={`prenom.nom${KWARK_DOMAIN}`}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          {error && <Alert tone="error">{error}</Alert>}
          <Button type="submit" loading={submitting} className="w-full">
            {submitting ? 'Envoi…' : 'Recevoir le lien'}
          </Button>
        </form>
      )}
      <div className="mt-6 text-center text-sm">
        <Link to="/connexion" className="font-medium text-indigo-600 hover:text-indigo-500">
          ← Retour à la connexion
        </Link>
      </div>
    </AuthCard>
  )
}
