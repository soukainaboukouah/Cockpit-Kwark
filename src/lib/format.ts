const dayFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' })
const dayYearFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
const timeFmt = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' })
const fullDayFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

/** Une date seule (« 2026-12-16 ») est lue comme un jour du calendrier, sans décalage de fuseau horaire. */
const isDateOnly = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value)
function toDate(value: string | Date): Date {
  if (value instanceof Date) return value
  if (isDateOnly(value)) {
    const [y, m, d] = value.split('-').map(Number)
    return new Date(y, m - 1, d)
  }
  return new Date(value)
}

/** Format de date unique de l'application : « 16 déc. » (avec l'année seulement si ce n'est pas l'année en cours). */
export function formatDay(value: string | Date): string {
  const d = toDate(value)
  return (d.getFullYear() === new Date().getFullYear() ? dayFmt : dayYearFmt).format(d)
}

/** « 16 déc., 14:32 » : pour les journaux où l'heure compte. */
export const formatDayTime = (value: string | Date) => `${formatDay(value)}, ${timeFmt.format(toDate(value))}`

/** Texte complet affiché au survol : « mercredi 16 décembre 2026 à 14:32 » (sans heure pour une date seule). */
export function formatFull(value: string | Date): string {
  const d = toDate(value)
  const day = fullDayFmt.format(d)
  return typeof value === 'string' && isDateOnly(value) ? day : `${day} à ${timeFmt.format(d)}`
}

/** Pluriel simple : plural(3, 'ticket') → « 3 tickets ». */
export const plural = (n: number, word: string, pluralWord = `${word}s`) => `${n} ${n > 1 ? pluralWord : word}`
