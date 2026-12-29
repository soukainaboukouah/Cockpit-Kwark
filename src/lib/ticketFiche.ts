import { formatDay } from './format'
import { formatHours } from './timesheet'
import { categoryLabel } from './ai'
import { typeLabel } from './issueTypes'
import { priorityLabel, statusLabel } from './tickets'
import type { TicketEvent, TicketPriority, TicketStatus } from '../types'

const hours = (v: string | null) => (v == null ? 'aucune' : `${formatHours(Number(v))} h`)

/** Phrase lisible pour une ligne de l'historique. */
export function eventText(e: TicketEvent): string {
  const from = e.from_value
  const to = e.to_value
  switch (e.kind) {
    case 'cree':
      return to === 'helpdesk' ? 'Demande reçue par le helpdesk' : 'Ticket créé'
    case 'statut':
      return `Statut : ${statusLabel(from as TicketStatus)} → ${statusLabel(to as TicketStatus)}`
    case 'priorite':
      return `Priorité : ${priorityLabel(from as TicketPriority)} → ${priorityLabel(to as TicketPriority)}`
    case 'assigne':
      if (!to) return `Assignation retirée (c’était ${from ?? 'une personne supprimée'})`
      return from ? `Assigné : ${from} → ${to}` : `Assigné à ${to}`
    case 'type':
      return `Type : ${typeLabel(from)} → ${typeLabel(to)}`
    case 'echeance':
      return `Échéance : ${from ? formatDay(from) : 'aucune'} → ${to ? formatDay(to) : 'aucune'}`
    case 'estimation':
      return `Temps prévu : ${hours(from)} → ${hours(to)}`
    case 'categorie':
      return `Catégorie : ${from ? categoryLabel(from) : 'aucune'} → ${to ? categoryLabel(to) : 'aucune'}`
    case 'points':
      return `Story points : ${from ?? '?'} → ${to ?? '?'}`
    case 'parent':
      if (!to) return `Détaché du ticket ${from ? `#${from}` : 'parent (supprimé)'}`
      return from ? `Ticket parent : #${from} → #${to}` : `Rattaché au ticket #${to}`
    case 'sprint':
      if (!to) return `Retiré du sprint${from ? ` « ${from} »` : ''} : retour au backlog`
      return from ? `Sprint : ${from} → ${to}` : `Ajouté au sprint « ${to} »`
    case 'titre':
      return `Titre modifié : « ${from ?? ''} » → « ${to ?? ''} »`
  }
}

/** Avancement du temps passé sur le temps prévu (la barre est bornée à 100 %, le texte dit le dépassement). */
export function progressOf(spent: number, estimate: number) {
  const ratio = estimate > 0 ? spent / estimate : 0
  return { percent: Math.round(ratio * 100), width: Math.min(100, Math.round(ratio * 100)), over: spent > estimate, overBy: Math.max(0, spent - estimate) }
}
