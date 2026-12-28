#!/usr/bin/env node
// Contrôle des contrastes (WCAG AA) des tokens de src/index.css, dans les deux thèmes : npm run test:contrastes
import { readFileSync } from 'node:fs'
const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
const read = (block) => Object.fromEntries([...block.matchAll(/--color-([a-z-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]))
const light = read(css.slice(css.indexOf('@theme {'), css.indexOf("data-theme='sombre'")))
const from = css.indexOf(":root[data-theme='sombre']")
const themes = { clair: light, sombre: { ...light, ...read(css.slice(from, css.indexOf('\n}', from))) } }

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }

const acts = Object.keys(light).filter((k) => /^act-.*-soft$/.test(k)).map((k) => k.slice(0, -5))
const text = [ // [texte, fonds] : 4,5:1 au moins
  ...['heading', 'ink', 'muted', 'periwinkle-pressed'].map((t) => [t, ['surface', 'page', 'neutral-soft', 'periwinkle-soft']]),
  ['placeholder', ['surface', 'page']],
  ...['success', 'warning', 'danger'].map((t) => [`${t}-ink`, ['surface', 'page', `${t}-soft`]]),
  ['heading', ['success-soft', 'warning-soft', 'danger-soft']], ['ink', ['success-soft', 'warning-soft', 'danger-soft']],
  ['#ffffff', ['action', 'action-hover', 'danger-fill', 'danger-hover', 'floating', 'navy', 'navy-active']],
  ['on-navy', ['navy', 'navy-active']], ['mint', ['floating', 'navy', 'navy-active']], ['navy', ['mint']],
  ['epic-ink', ['epic-soft']], ['subtask-ink', ['subtask-soft']],
  ...acts.map((a) => [`${a}-ink`, [`${a}-soft`]]),
]
const shapes = [['field', ['surface']], ['periwinkle-pressed', ['surface', 'page']], ['action', ['surface']], ['chart-hours', ['surface']], ...acts.map((a) => [a, ['surface']])] // 3:1 au moins
let bad = 0
for (const [name, t] of Object.entries(themes)) {
  const get = (k) => (k.startsWith('#') ? k : t[k])
  let n = 0
  for (const [list, min] of [[text, 4.5], [shapes, 3]]) for (const [fg, bgs] of list) for (const bg of bgs) {
    n++
    const r = ratio(get(fg), get(bg))
    if (r < min) { bad++; console.log(`ÉCHEC ${name} : ${fg} sur ${bg} = ${r.toFixed(2)}:1 (minimum ${min}:1)`) }
  }
  console.log(`${name} : ${n} couples contrôlés`)
}
console.log(bad ? `❌ ${bad} contraste(s) insuffisant(s)` : '✅ Tous les contrastes sont conformes')
process.exit(bad ? 1 : 0)
