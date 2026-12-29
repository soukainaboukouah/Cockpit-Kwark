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

export type ThemeChoice = 'clair' | 'sombre' | 'systeme'

/** Le profil de la personne connectée : en plus de l'identité, ses préférences personnelles (modifiables par elle seule). */
export interface MyProfile extends Profile {
  first_name: string
  last_name: string
  job_title: string | null
  weekly_target_minutes: number
  notify_assignment_email: boolean
  notify_reminder_email: boolean
  notify_mention_email: boolean
  landing_page: LandingPage
  /** Apparence choisie, gardée sur tous les appareils. */
  theme: ThemeChoice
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

/** Types façon Jira (V2). L'ancienne colonne `ticket_type` reste en base pour l'historique, l'application ne la lit plus. */
export const ISSUE_TYPES = ['epic', 'story', 'tache', 'bug', 'sous_tache'] as const
export type IssueType = (typeof ISSUE_TYPES)[number]

/** Échelle de Fibonacci des story points ; `null` = à estimer (« ? »). */
export const STORY_POINTS = [1, 2, 3, 5, 8, 13] as const

export const LINK_KINDS = ['bloque', 'doublon', 'lie', 'cause'] as const
export type LinkKind = (typeof LINK_KINDS)[number]
/** Un lien se lit de la source vers la cible (« source bloque cible ») ; l'inverse est calculé à l'affichage. */
export interface TicketLink {
  id: string
  kind: LinkKind
  source: Ticket
  target: Ticket
}

export type TicketEventKind = 'cree' | 'statut' | 'priorite' | 'assigne' | 'type' | 'echeance' | 'estimation' | 'categorie' | 'titre' | 'points' | 'parent' | 'sprint'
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
  issue_type: IssueType
  /** Epic (pour une Story, une Tâche, un Bug) ou ticket parent (pour une sous-tâche). */
  parent_id: string | null
  story_points: number | null
  /** Sprint du ticket (vide = backlog). Une sous-tâche suit toujours celui de son parent. */
  sprint_id: string | null
  // Échéance (AAAA-MM-JJ) et temps prévu en minutes, facultatifs
  due_date: string | null
  estimate_minutes: number | null
  /** Ordre choisi à la main dans un bloc du backlog (vide = priorité puis date). */
  position: number | null
  // Catégorie validée par une personne de l'équipe (jamais posée par l'IA seule)
  category: string | null
  // Suggestion de l'assistant IA (étape F4) ; le brouillon et la justification se lisent via get_ai_suggestion
  ai_category: string | null
  ai_priority: TicketPriority | null
  ai_status: AiStatus | null
}

export type SprintStatus = 'planifie' | 'actif' | 'termine'

export interface Sprint {
  id: string
  project_id: string
  name: string
  goal: string
  status: SprintStatus
  /** Dates AAAA-MM-JJ, choisies au démarrage. */
  start_date: string | null
  end_date: string | null
  completed_at: string | null
  /** Photo du sprint à sa clôture. */
  report: SprintReport | null
  created_at: string
}

export interface SprintReport {
  total_tickets: number
  done_tickets: number
  total_points: number
  done_points: number
  spent_minutes: number
  planned_minutes: number
  /** Où sont partis les tickets non terminés (vide s'il n'y en avait pas). */
  moved_to: string | null
  tickets: { number: number; title: string; type: IssueType; status: TicketStatus; points: number | null }[]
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
  /** Personnes mentionnées (notes internes seulement). `label` = nom au moment de la mention. */
  mentions?: { user_id: string; label: string }[]
}

/** Pièce jointe d'un ticket : un fichier du stockage privé, ou un lien. */
export interface TicketAttachment {
  id: string
  ticket_id: string
  /** Vide : jointe au ticket lui-même. Sinon, jointe à ce commentaire. */
  comment_id: string | null
  kind: 'fichier' | 'lien'
  name: string
  storage_path: string | null
  url: string | null
  mime_type: string | null
  size_bytes: number | null
  author_id: string | null
  author_name: string
  created_at: string
  comment: { visibility: 'interne' | 'public' } | null
  /** Calculés à la lecture : adresse à ouvrir (signée, valable 1 h pour un fichier) et miniature d'image. */
  href?: string | null
  preview?: string | null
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
  type: 'nouveau_ticket_helpdesk' | 'assignation' | 'relance_feuille_de_temps' | 'mention' | 'piece_jointe' | 'feuille_validee' | 'feuille_a_corriger' | 'feuille_rouverte'
  /** Lundi de la semaine concernée (feuilles de temps). */
  week_start: string | null
  /** Commentaire concerné (mention, pièce jointe à une note) : la cloche y mène directement. */
  comment_id: string | null
  message: string
  read_at: string | null
  created_at: string
  /** Numéro lisible du ticket concerné (pour ouvrir sa fiche). */
  ticket: { ticket_number: number } | null
}

export type WeekStatus = 'brouillon' | 'soumise' | 'validee' | 'a_corriger'

/** État de la semaine d'une personne. Une semaine sans ligne en base est un brouillon. */
export interface TimesheetWeek {
  user_id: string
  /** Lundi de la semaine (AAAA-MM-JJ). */
  week_start: string
  status: WeekStatus
  /** Mot de la personne à la soumission. */
  comment: string
  /** Motif du renvoi. */
  review_comment: string
  submitted_at: string | null
  reviewed_at: string | null
  reviewed_by: string | null
  reviewer_name: string
  reminded_at: string | null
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
