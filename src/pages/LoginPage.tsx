import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { Alert, AuthCard, Button, Loader, Input } from '../components/ui'
import { supabase, supabaseConfigError } from '../lib/supabase'
import { frenchError } from '../lib/errors'
import { KWARK_DOMAIN, validateKwarkEmail } from '../lib/validation'

export function LoginPage() {
  const { session, loading } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (loading && !submitting) return <Loader fullPage />
  if (session && !submitting) return <Navigate to={from} replace />

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const emailError = validateKwarkEmail(email)
    if (emailError) return setError(emailError)
    if (!password) return setError('Le mot de passe est obligatoire.')

    setSubmitting(true)
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    })
    if (signInError) {
      setError(frenchError(signInError, 'La connexion a échoué. Réessayez.'))
      setSubmitting(false)
      return
    }
    navigate(from, { replace: true })
  }

  return (
    <AuthCard title="Connexion" subtitle="Accès réservé aux équipes de Kwark Éducation.">
      {supabaseConfigError && (
        <Alert tone="error" className="mb-4">
          {supabaseConfigError}
        </Alert>
      )}
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input
          label="Adresse e-mail"
          type="email"
          autoComplete="email"
          placeholder={`prenom.nom${KWARK_DOMAIN}`}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <Input
          label="Mot de passe"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" loading={submitting} className="w-full">
          {submitting ? 'Connexion…' : 'Se connecter'}
        </Button>
      </form>
      <div className="mt-6 text-center text-sm">
        <Link to="/mot-de-passe-oublie" className="font-medium text-periwinkle-pressed hover:underline">
          Mot de passe oublié ?
        </Link>
      </div>
      <p className="mt-4 text-center text-xs text-muted">
        Pas encore de compte ?{' '}
        <Link to="/inscription" className="font-medium text-periwinkle-pressed hover:underline">
          Créer mon compte
        </Link>
        <br />
        (réservé aux adresses {KWARK_DOMAIN})
      </p>
    </AuthCard>
  )
}
