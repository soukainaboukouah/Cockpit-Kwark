import { supabase } from './supabase'
import { PROJECT_COLUMNS } from './tickets'
import type { Project } from '../types'

/** Projets actifs que l'on peut attribuer à une personne (écran Administration) ou lister dans le menu. */
export async function fetchActiveProjects(): Promise<Project[]> {
  const { data, error } = await supabase.from('projects').select(PROJECT_COLUMNS).eq('status', 'actif').order('name')
  if (error) throw error
  return (data ?? []) as unknown as Project[]
}

export const fetchAssignableProjects = fetchActiveProjects

const PROJECTS_CHANGED = 'cockpit:projects-changed'

/** À appeler après création, modification ou archivage : le menu latéral se remet à jour. */
export function notifyProjectsChanged() {
  window.dispatchEvent(new Event(PROJECTS_CHANGED))
}

export function onProjectsChanged(listener: () => void) {
  window.addEventListener(PROJECTS_CHANGED, listener)
  return () => window.removeEventListener(PROJECTS_CHANGED, listener)
}
