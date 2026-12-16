import { plural } from './format'

/** Objectif hebdomadaire de saisie de temps (35 h), affiché sur « Mon travail ». */
export const WEEKLY_TARGET_MINUTES = 35 * 60

/** Tickets affichés par colonne sur « Mon travail » : les suivants sont derrière le lien « + N autres ». */
export const COLUMN_LIMIT = 5

const dayFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })

/** « mercredi 16 décembre » */
export const todayLabel = (d: Date) => dayFmt.format(d)

/** Prénom pour « Bonjour … » : premier mot du nom complet, sinon la partie de l'e-mail avant le @. */
export function firstName(fullName: string | null | undefined, email: string): string {
  const word = fullName?.trim().split(/\s+/)[0]
  if (word) return word
  const local = email.split('@')[0].split(/[._-]/)[0] ?? ''
  return local ? local.charAt(0).toUpperCase() + local.slice(1) : ''
}

export interface WorkSituation {
  blocked: number
  urgent: number
  toTriage: number
  inProgress: number
  todo: number
}

/** Phrase d'aide sous « Bonjour » : la chose la plus importante à faire, selon la situation de la personne. */
export function helpSentence(s: WorkSituation): string {
  if (s.blocked > 0) return `Vous avez ${plural(s.blocked, 'ticket bloqué', 'tickets bloqués')} : demandez de l’aide pour ${s.blocked > 1 ? 'les' : 'le'} débloquer.`
  if (s.urgent > 0) return `Vous avez ${plural(s.urgent, 'ticket urgent', 'tickets urgents')} à traiter en priorité.`
  if (s.toTriage > 0) {
    return s.toTriage > 1
      ? `${s.toTriage} nouvelles demandes attendent d’être prises en charge.`
      : '1 nouvelle demande attend d’être prise en charge.'
  }
  if (s.inProgress > 0) return `Vous avez ${plural(s.inProgress, 'ticket en cours', 'tickets en cours')}. Bonne journée !`
  if (s.todo > 0) return `Rien d’urgent : ${plural(s.todo, 'ticket vous attend', 'tickets vous attendent')} dans « À faire ».`
  return 'Tout est à jour. Profitez-en pour saisir votre temps ou parcourir les projets.'
}
