import { formatHours } from './timesheet'
import { categoryLabel } from './ai'
import { priorityLabel, statusLabel, typeLabel } from './tickets'
import type { TicketEvent, TicketPriority, TicketStatus, TicketType } from '../types'

const dayFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
/** « 2026-12-24 » → « 24 décembre 2026 » (sans passer par le fuseau horaire). */
export const formatDueDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return dayFmt.format(new Date(y, m - 1, d))
}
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
      return `Type : ${typeLabel(from as TicketType | null)} → ${typeLabel(to as TicketType | null)}`
    case 'echeance':
      return `Échéance : ${from ? formatDueDate(from) : 'aucune'} → ${to ? formatDueDate(to) : 'aucune'}`
    case 'estimation':
      return `Temps prévu : ${hours(from)} → ${hours(to)}`
    case 'categorie':
      return `Catégorie : ${from ? categoryLabel(from) : 'aucune'} → ${to ? categoryLabel(to) : 'aucune'}`
    case 'titre':
      return `Titre modifié : « ${from ?? ''} » → « ${to ?? ''} »`
  }
}

/** Avancement du temps passé sur le temps prévu (la barre est bornée à 100 %, le texte dit le dépassement). */
export function progressOf(spent: number, estimate: number) {
  const ratio = estimate > 0 ? spent / estimate : 0
  return { percent: Math.round(ratio * 100), width: Math.min(100, Math.round(ratio * 100)), over: spent > estimate, overBy: Math.max(0, spent - estimate) }
}
