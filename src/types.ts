export const ROLES = ['super_admin', 'membre', 'collaborateur'] as const
export type Role = (typeof ROLES)[number]

export interface Profile {
  id: string
  full_name: string
  email: string
  role: Role
  created_at: string
}

export type LandingPage = 'auto' | 'tickets' | 'projets' | 'feuille_de_temps' | 'tableau_de_bord' | 'mes_demandes'

/** Le profil de la personne connectée : en plus de l'identité, ses préférences personnelles (modifiables par elle seule). */
export interface MyProfile extends Profile {
  first_name: string
  last_name: string
  job_title: string | null
  weekly_target_minutes: number
  notify_assignment_email: boolean
  notify_reminder_email: boolean
  landing_page: LandingPage
}

export interface ProjectMember {
  project_id: string
  user_id: string
}

export const PROJECT_STATUSES = ['actif', 'archive'] as const
export type ProjectStatus = (typeof PROJECT_STATUSES)[number]

export interface Project {
  id: string
  name: string
  description: string
  status: ProjectStatus
  created_at: string
  created_by: string | null
}

export const TICKET_STATUSES = ['a_faire', 'en_cours', 'bloque', 'fait'] as const
export type TicketStatus = (typeof TICKET_STATUSES)[number]

export const TICKET_PRIORITIES = ['basse', 'normale', 'haute', 'urgente'] as const
export type TicketPriority = (typeof TICKET_PRIORITIES)[number]

export type TicketSource = 'interne' | 'helpdesk'

export const TICKET_TYPES = ['tache', 'bug', 'evolution', 'support', 'autre'] as const
export type TicketType = (typeof TICKET_TYPES)[number]

export type TicketEventKind = 'cree' | 'statut' | 'priorite' | 'assigne' | 'type' | 'echeance' | 'estimation' | 'categorie' | 'titre'
/** Une ligne de l'historique d'un ticket (écrite par la base, jamais par l'application). */
export interface TicketEvent {
  id: string
  ticket_id: string
  actor_id: string | null
  actor_name: string | null
  kind: TicketEventKind
  from_value: string | null
  to_value: string | null
  created_at: string
}

export interface Ticket {
  id: string
  project_id: string
  ticket_number: number
  title: string
  description: string
  status: TicketStatus
  priority: TicketPriority
  source: TicketSource
  assignee_id: string | null
  requester_id: string | null
  requester_name: string | null
  requester_email: string | null
  resolved_at: string | null
  created_at: string
  updated_at: string
  // Lot C : type, échéance (AAAA-MM-JJ) et temps prévu en minutes, tous facultatifs
  ticket_type: TicketType | null
  due_date: string | null
  estimate_minutes: number | null
  /** Ordre choisi à la main dans « À faire » (vide = ordre habituel). */
  position: number | null
  // Catégorie validée par une personne de l'équipe (jamais posée par l'IA seule)
  category: string | null
  // Suggestion de l'assistant IA (étape F4) ; le brouillon et la justification se lisent via get_ai_suggestion
  ai_category: string | null
  ai_priority: TicketPriority | null
  ai_status: AiStatus | null
}

export type AiStatus = 'en_attente' | 'propose' | 'valide' | 'ignore' | 'echec'

export interface TicketComment {
  id: string
  ticket_id: string
  author_id: string | null
  author_name: string
  body: string
  /** « interne » : visible de l'équipe seulement ; « public » : visible aussi du collaborateur demandeur. */
  visibility: 'interne' | 'public'
  /** Renseigné quand le commentaire est une réponse envoyée par e-mail au demandeur. */
  email_status: 'envoye' | 'echec' | null
  emailed_to: string | null
  created_at: string
  updated_at: string
}

/** Une personne de l'équipe d'un projet (pour les listes « Assigné à »). */
export interface MemberOption {
  id: string
  full_name: string
  email: string
}

export interface AppNotification {
  id: string
  user_id: string
  ticket_id: string | null
  type: 'nouveau_ticket_helpdesk'
  message: string
  read_at: string | null
  created_at: string
  /** Numéro lisible du ticket concerné (pour ouvrir sa fiche). */
  ticket: { ticket_number: number } | null
}

/** Une saisie de temps : les heures d'une personne, un jour, sur un projet (ou un ticket, ou « Hors projet »). */
export interface TimeEntry {
  id: string
  user_id: string
  project_id: string | null
  ticket_id: string | null
  /** Libellé libre, seulement pour une ligne « Hors projet ». */
  activity_label: string | null
  /** Jour au format AAAA-MM-JJ. */
  work_date: string
  duration_minutes: number
  comment: string
  // Lot D : type d'activité (11 types), client, lieu (facultatifs) et « facturable »
  activity_type: string | null
  client: string | null
  location: string | null
  billable: boolean
  /** Heure de début facultative (« HH:MM:SS »), sert à ordonner la journée. */
  start_time: string | null
  created_at: string
  updated_at: string
}

/** Projet proposé pour la saisie des heures (liste renvoyée par list_timesheet_projects). */
export interface TimesheetProject {
  id: string
  name: string
  status: ProjectStatus
}
