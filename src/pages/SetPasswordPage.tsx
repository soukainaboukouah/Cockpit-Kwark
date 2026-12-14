import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { Alert, AuthCard, Button, FullPageLoader, TextField } from '../components/ui'
import { initialUrlParams, supabase } from '../lib/supabase'
import { frenchError } from '../lib/errors'
import { PASSWORD_MIN_LENGTH, validatePassword } from '../lib/validation'

/**
 * Écran ouvert depuis le lien d'invitation (premier mot de passe)
 * ou depuis le lien « mot de passe oublié » (nouveau mot de passe).
 */
export function SetPasswordPage() {
  const { session, loading, lastEvent } = useAuth()
  const navigate = useNavigate()

  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const linkType = initialUrlParams.get('type')
  const isInvite = linkType === 'invite' || linkType === 'signup'
  const isRecovery = linkType === 'recovery' || lastEvent === 'PASSWORD_RECOVERY'
  const linkErrorCode = initialUrlParams.get('error_code') ?? initialUrlParams.get('error')

  const title = isInvite ? 'Bienvenue ! Choisissez votre mot de passe' : 'Choisissez un nouveau mot de passe'

  if (loading && !session) return <FullPageLoader label="Vérification du lien…" />

  if (!session) {
    const expired = linkErrorCode === 'otp_expired' || linkErrorCode === 'access_denied'
    return (
      <AuthCard title="Lien invalide ou expiré">
        <Alert tone="error">
          {expired
            ? 'Ce lien a expiré ou a déjà été utilisé.'
            : 'Ce lien n’est pas valide. Ouvrez le lien le plus récent reçu par e-mail.'}{' '}
          Vous pouvez demander un nouveau lien ci-dessous ; s’il s’agit d’une invitation, la super admin peut aussi
          vous renvoyer une invitation.
        </Alert>
        <div className="mt-6 flex flex-col gap-3 text-center text-sm">
          <Link to="/mot-de-passe-oublie" className="font-medium text-indigo-600 hover:text-indigo-500">
            Recevoir un nouveau lien
          </Link>
          <Link to="/connexion" className="text-slate-600 hover:text-slate-800">
            ← Retour à la connexion
          </Link>
        </div>
      </AuthCard>
    )
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const validationError = validatePassword(password, confirmation)
    if (validationError) return setError(validationError)

    setSubmitting(true)
    const { error: updateError } = await supabase.auth.updateUser({ password })
    setSubmitting(false)
    if (updateError) return setError(frenchError(updateError, 'Le mot de passe n’a pas pu être enregistré. Réessayez.'))
    setDone(true)
  }

  if (done) {
    return (
      <AuthCard title="Mot de passe enregistré">
        <Alert tone="success">Votre mot de passe est enregistré. Vous pouvez maintenant utiliser Cockpit Kwark.</Alert>
        <Button className="mt-6 w-full" onClick={() => navigate('/', { replace: true })}>
          Accéder à mon espace
        </Button>
      </AuthCard>
    )
  }

  return (
    <AuthCard
      title={title}
      subtitle={
        <>
          Compte : <strong>{session.user.email}</strong>
          {isRecovery && !isInvite ? ' — votre ancien mot de passe ne fonctionnera plus.' : ''}
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <TextField
          label="Mot de passe"
          type="password"
          autoComplete="new-password"
          hint={`Au moins ${PASSWORD_MIN_LENGTH} caractères.`}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <TextField
          label="Confirmez le mot de passe"
          type="password"
          autoComplete="new-password"
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
          required
        />
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" loading={submitting} className="w-full">
          {submitting ? 'Enregistrement…' : 'Enregistrer mon mot de passe'}
        </Button>
      </form>
    </AuthCard>
  )
}
