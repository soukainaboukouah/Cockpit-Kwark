import { supabase } from './supabase'
import { frenchError } from './errors'
import type { ThemeChoice } from '../types'

/** Copie locale du choix, lue par public/theme.js avant l'affichage. La référence est `profiles.theme`. */
const KEY = 'kboard:theme'
const systemDark = window.matchMedia('(prefers-color-scheme: dark)')
let current: ThemeChoice = 'clair'

const paint = () => {
  const dark = current === 'sombre' || (current === 'systeme' && systemDark.matches)
  if (dark) document.documentElement.dataset.theme = 'sombre'
  else delete document.documentElement.dataset.theme
}
// « Système » : l'application suit le réglage de l'appareil, même s'il change pendant qu'elle est ouverte.
systemDark.addEventListener('change', paint)

export function applyTheme(choice: ThemeChoice) {
  current = choice
  try {
    localStorage.setItem(KEY, choice)
  } catch {
    // stockage indisponible : le thème s'appliquera après la connexion
  }
  paint()
}

/** Enregistre le choix sur le profil. Renvoie un message en français en cas d'échec. */
export async function saveTheme(userId: string, choice: ThemeChoice): Promise<string | null> {
  const { error } = await supabase.from('profiles').update({ theme: choice }).eq('id', userId)
  return error ? frenchError(error, 'Votre choix n’a pas pu être enregistré. Réessayez.') : null
}
