import { useCallback, useEffect, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { isTimesheetView, parseValidISODate, toISODate, type TimesheetView } from '../../lib/timesheet'

const storageKey = (userId: string) => `kboard:vue-temps:${userId}`

function readStored(userId: string): TimesheetView | null {
  try {
    const v = window.localStorage.getItem(storageKey(userId))
    return isTimesheetView(v) ? v : null
  } catch {
    return null
  }
}

/**
 * Vue (jour / semaine / mois) et date de la feuille de temps.
 * Tout est dans l'adresse (`?vue=mois&date=2026-12-16`) pour qu'un lien ou le bouton « Retour » retrouve la même page.
 * Sans `vue` dans l'adresse, on reprend la dernière vue choisie par cette personne (mémorisée dans le navigateur),
 * sinon la semaine.
 */
export function useTimesheetPeriod(userId: string) {
  const [params, setParams] = useSearchParams()
  const urlView = params.get('vue')
  const urlDate = params.get('date')

  const view: TimesheetView = isTimesheetView(urlView) ? urlView : ((userId && readStored(userId)) || 'semaine')
  const date = useMemo(() => parseValidISODate(urlDate) ?? new Date(), [urlDate])
  const iso = toISODate(date)

  // L'adresse contient toujours la vue et la date (on complète sans ajouter d'entrée dans l'historique).
  useEffect(() => {
    if (!userId) return
    if (isTimesheetView(urlView) && parseValidISODate(urlDate)) return
    const next = new URLSearchParams(params)
    next.set('vue', view)
    next.set('date', iso)
    setParams(next, { replace: true })
  }, [userId, urlView, urlDate, view, iso, params, setParams])

  // La vue affichée devient la vue préférée de la personne.
  useEffect(() => {
    if (!userId) return
    try {
      window.localStorage.setItem(storageKey(userId), view)
    } catch {
      /* navigateur sans stockage : la vue n'est simplement pas mémorisée */
    }
  }, [userId, view])

  const go = useCallback(
    (nextView: TimesheetView, nextDate: Date) => {
      const next = new URLSearchParams(params)
      next.set('vue', nextView)
      next.set('date', toISODate(nextDate))
      setParams(next)
    },
    [params, setParams],
  )

  return { view, date, iso, go }
}

/** Adresse d'une vue à une date : sert aux liens (« clic sur un jour = vue Jour »). */
export const timesheetLink = (view: TimesheetView, iso: string) => `/feuille-de-temps?vue=${view}&date=${iso}`
