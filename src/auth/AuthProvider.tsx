import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { frenchError } from '../lib/errors'
import type { Profile } from '../types'

interface AuthContextValue {
  /** Session Supabase (null = personne n'est connecté). */
  session: Session | null
  /** Profil de la personne connectée (contient son rôle). */
  profile: Profile | null
  /** Vrai tant que l'on ne sait pas encore si quelqu'un est connecté, ou que le profil se charge. */
  loading: boolean
  /** Message si le profil n'a pas pu être chargé. */
  profileError: string | null
  /** Dernier évènement d'authentification (ex. PASSWORD_RECOVERY). */
  lastEvent: AuthChangeEvent | null
  refreshProfile: () => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [sessionReady, setSessionReady] = useState(false)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [profileLoading, setProfileLoading] = useState(false)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [lastEvent, setLastEvent] = useState<AuthChangeEvent | null>(null)

  // 1. Suivre la session (connexion, déconnexion, lien d'invitation…).
  useEffect(() => {
    let active = true
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (active) setSession(data.session)
      })
      .finally(() => {
        if (active) setSessionReady(true)
      })

    const { data } = supabase.auth.onAuthStateChange((event, newSession) => {
      setLastEvent(event)
      setSession(newSession)
      setSessionReady(true)
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  const userId = session?.user.id ?? null

  const loadProfile = useCallback(async (id: string) => {
    setProfileLoading(true)
    setProfileError(null)
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, email, role, created_at')
      .eq('id', id)
      .maybeSingle()
    if (error) {
      setProfile(null)
      setProfileError(frenchError(error, 'Impossible de charger votre profil. Réessayez.'))
    } else if (!data) {
      setProfile(null)
      setProfileError('Aucun profil n’est associé à votre compte. Contactez une super admin.')
    } else {
      setProfile(data as Profile)
    }
    setProfileLoading(false)
  }, [])

  // 2. Charger le profil quand la personne connectée change.
  useEffect(() => {
    if (!userId) {
      setProfile(null)
      setProfileError(null)
      return
    }
    void loadProfile(userId)
  }, [userId, loadProfile])

  const refreshProfile = useCallback(async () => {
    if (userId) await loadProfile(userId)
  }, [userId, loadProfile])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    setProfile(null)
  }, [])

  // Pendant le court instant entre l'arrivée de la session et le début du chargement
  // du profil, on considère aussi que l'on charge.
  const loading = !sessionReady || profileLoading || (!!userId && !profile && !profileError)

  const value = useMemo<AuthContextValue>(
    () => ({ session, profile, loading, profileError, lastEvent, refreshProfile, signOut }),
    [session, profile, loading, profileError, lastEvent, refreshProfile, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth doit être utilisé dans <AuthProvider>.')
  return ctx
}
