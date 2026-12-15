// Export CSV prévu pour Excel en français : séparateur point-virgule, UTF-8 avec BOM, fins de ligne Windows.

const BOM = '﻿'

/**
 * Protège contre les « formules » : une cellule qui commence par = + - @ (ou tabulation) serait calculée par Excel.
 * On la fait précéder d'une apostrophe (un titre de ticket est écrit par un visiteur, il n'est pas de confiance).
 */
function neutralize(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
}

function escapeCell(value: string): string {
  const v = neutralize(value)
  return /[";\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

export function buildCsv(header: string[], rows: string[][]): string {
  const lines = [header, ...rows].map((row) => row.map(escapeCell).join(';'))
  return BOM + lines.join('\r\n') + '\r\n'
}

/** Télécharge un fichier texte dans le navigateur. */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
