import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './AuthProvider'
import { Alert, AuthCard, Button, Loader } from '../components/ui'
import { homePathFor } from '../lib/roles'
import type { Role } from '../types'

/**
 * Protège les pages de l'application :
 * - pas connecté(e) → écran de connexion ;
 * - rôle non autorisé pour cette page → page d'accueil de son rôle.
 */
export function ProtectedRoute({ roles }: { roles?: Role[] }) {
  const { session, profile, loading, profileError, refreshProfile, signOut } = useAuth()
  const location = useLocation()

  if (loading) return <Loader fullPage label="Chargement de votre espace…" />

  if (!session) return <Navigate to="/connexion" replace state={{ from: location.pathname }} />

  if (profileError || !profile) {
    return (
      <AuthCard title="Accès impossible">
        <Alert tone="error">{profileError ?? 'Profil introuvable.'}</Alert>
        <div className="mt-6 flex gap-3">
          <Button onClick={() => void refreshProfile()}>Réessayer</Button>
          <Button variant="secondary" onClick={() => void signOut()}>
            Se déconnecter
          </Button>
        </div>
      </AuthCard>
    )
  }

  if (roles && !roles.includes(profile.role)) return <Navigate to={homePathFor(profile.role, profile.landing_page)} replace />

  return <Outlet />
}

/** Redirige vers la page d'accueil du rôle de la personne connectée. */
export function HomeRedirect() {
  const { session, profile, loading } = useAuth()
  if (loading) return <Loader fullPage />
  if (!session) return <Navigate to="/connexion" replace />
  if (!profile) return <ProtectedRoute />
  return <Navigate to={homePathFor(profile.role, profile.landing_page)} replace />
}
