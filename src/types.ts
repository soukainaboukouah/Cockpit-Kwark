export const ROLES = ['super_admin', 'membre', 'collaborateur'] as const
export type Role = (typeof ROLES)[number]

export interface Profile {
  id: string
  full_name: string
  email: string
  role: Role
  created_at: string
}

export interface ProjectMember {
  project_id: string
  user_id: string
}

/** Un projet (la table projects arrivera à l'étape suivante). */
export interface Project {
  id: string
  name: string
}
