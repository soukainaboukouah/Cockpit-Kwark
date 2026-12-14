import type { Project } from '../types'

/**
 * Liste des projets que l'on peut attribuer à une personne.
 * La table « projects » sera créée à l'étape suivante : d'ici là, la liste est vide.
 * Il suffira alors de remplacer le contenu de cette fonction par une requête Supabase.
 */
export async function fetchAssignableProjects(): Promise<Project[]> {
  return []
}
