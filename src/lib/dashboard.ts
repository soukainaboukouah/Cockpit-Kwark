import { frenchError } from './errors'
import { supabase } from './supabase'
import { formatTotal } from './timesheet'

/** Réponse de la fonction SQL get_dashboard (tous les chiffres sont calculés par la base). */
export interface DashboardData {
  scope: 'tous' | 'mes_projets'
  week_start: string
  month_start: string
  cards: {
    open: number
    new_requests_week: number
    urgent_open: number
    blocked: number
    month_minutes: number
  }
  open_by_project: { project_id: string; name: string; open: number }[]
  hours_by_project: { project_id: string | null; name: string; minutes: number }[]
  weekly: { week_start: string; created: number; resolved: number }[]
}

/** Charge les chiffres ; la base applique les règles d'accès (un membre ne reçoit que ses projets et ses heures). */
export async function fetchDashboard(projectId: string | null): Promise<DashboardData> {
  const { data, error } = await supabase.rpc('get_dashboard', { p_project_id: projectId })
  if (error) throw new Error(frenchError(error, 'Impossible de charger le tableau de bord.'))
  return data as unknown as DashboardData
}

/** « 2026-12-14 » → « 14/12 » (sans passer par un fuseau horaire : c'est une date, pas un instant). */
export function shortDay(iso: string): string {
  const [, m, d] = iso.split('-')
  return `${d}/${m}`
}

export const dayMonthFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' })
export const longDay = (iso: string): string => {
  const [y, m, d] = iso.split('-').map(Number)
  return dayMonthFmt.format(new Date(y, m - 1, d))
}
export const monthLabel = (iso: string): string => {
  const [y, m] = iso.split('-').map(Number)
  return new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1))
}

export { formatTotal }
