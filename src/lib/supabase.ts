import { createClient } from '@supabase/supabase-js'

// Les valeurs viennent du fichier .env (jamais écrites dans le code).
// Voir .env.example pour la liste des variables attendues.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabaseConfigError =
  !supabaseUrl || !supabaseAnonKey
    ? 'Configuration manquante : VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY doivent être définies dans le fichier .env.'
    : null

export const supabase = createClient(supabaseUrl ?? 'http://localhost', supabaseAnonKey ?? 'missing-key', {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    // Nécessaire pour les liens d'invitation et de réinitialisation du mot de passe.
    detectSessionInUrl: true,
  },
})
