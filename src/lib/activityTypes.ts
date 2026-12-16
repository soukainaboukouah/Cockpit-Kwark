/*
 * Types d'activité d'une ligne de feuille de temps (palette fixe).
 * Les couleurs viennent des jetons « act-* » de src/index.css : les noms de classes sont écrits en entier
 * pour que Tailwind les repère (pas de classe construite à la volée).
 */
export const ACTIVITY_TYPES = ['ticket', 'projet', 'reunion', 'tache', 'salon', 'avant_vente', 'formation', 'deplacement', 'admin', 'absence', 'veille'] as const
export type ActivityType = (typeof ACTIVITY_TYPES)[number]

export interface ActivityConfig {
  label: string
  help: string
  /** Exemple de libellé adapté au type. */
  placeholder: string
  badge: string
  dot: string
}

export const ACTIVITY_CONFIG: Record<ActivityType, ActivityConfig> = {
  ticket: { label: 'Ticket', help: 'Lié à un ticket existant', placeholder: '', badge: 'bg-act-ticket-soft text-act-ticket-ink', dot: 'bg-act-ticket' },
  projet: { label: 'Projet (sans ticket)', help: 'Recette, suivi, livrable…', placeholder: 'Recette du livrable 2', badge: 'bg-act-projet-soft text-act-projet-ink', dot: 'bg-act-projet' },
  reunion: { label: 'Réunion', help: 'Interne ou client', placeholder: 'Comité de pilotage GoodGrades', badge: 'bg-act-reunion-soft text-act-reunion-ink', dot: 'bg-act-reunion' },
  tache: { label: 'Tâche', help: 'Travail sans ticket', placeholder: 'Préparation du support de démo', badge: 'bg-act-tache-soft text-act-tache-ink', dot: 'bg-act-tache' },
  salon: { label: 'Salon / événement', help: 'Commercial, conférence', placeholder: 'Salon Educatech – stand Kwark', badge: 'bg-act-salon-soft text-act-salon-ink', dot: 'bg-act-salon' },
  avant_vente: { label: 'Avant-vente', help: 'RDV prospect, devis', placeholder: 'RDV prospect – lycée Jean Moulin', badge: 'bg-act-avant-vente-soft text-act-avant-vente-ink', dot: 'bg-act-avant-vente' },
  formation: { label: 'Formation', help: 'Suivie ou donnée', placeholder: 'Formation accessibilité RGAA', badge: 'bg-act-formation-soft text-act-formation-ink', dot: 'bg-act-formation' },
  deplacement: { label: 'Déplacement', help: 'Trajet professionnel', placeholder: 'Trajet Paris – Lyon', badge: 'bg-act-deplacement-soft text-act-deplacement-ink', dot: 'bg-act-deplacement' },
  admin: { label: 'Administratif', help: 'Mails, notes de frais', placeholder: 'Notes de frais de novembre', badge: 'bg-act-admin-soft text-act-admin-ink', dot: 'bg-act-admin' },
  absence: { label: 'Absence', help: 'Congés, maladie, RTT', placeholder: 'Congés', badge: 'bg-act-absence-soft text-act-absence-ink', dot: 'bg-act-absence' },
  veille: { label: 'Veille', help: 'Lecture, benchmark, suivi du marché', placeholder: 'Veille sur les outils no code', badge: 'bg-act-veille-soft text-act-veille-ink', dot: 'bg-act-veille' },
}

/** Types pour lesquels on demande aussi un lieu. */
export const ASKS_LOCATION: ActivityType[] = ['salon', 'deplacement']

export const isActivityType = (v: string | null | undefined): v is ActivityType => !!v && (ACTIVITY_TYPES as readonly string[]).includes(v)
export const activityLabel = (t: string | null | undefined) => (isActivityType(t) ? ACTIVITY_CONFIG[t].label : 'Non précisé')

/** Regroupement de la carte « Répartition de la semaine ». */
export type ActivityGroup = 'projets' | 'reunions' | 'autres'
export const GROUP_LABELS: Record<ActivityGroup, string> = { projets: 'Projets', reunions: 'Réunions', autres: 'Autres' }
export const groupOf = (t: string | null | undefined): ActivityGroup => (t === 'ticket' || t === 'projet' ? 'projets' : t === 'reunion' ? 'reunions' : 'autres')
