// Outils communs aux tests ciblés par lot (npm run test:ux:lots).
// Ils jouent de vrais parcours dans un navigateur avec les comptes de démonstration (npm run seed:demo).
import { readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import axe from '@axe-core/playwright'
export { chromium }
export const AxeBuilder = axe.default ?? axe
export const ROOT = fileURLToPath(new URL('../../', import.meta.url))
// Le mot de passe des comptes de démonstration vient du fichier local ignoré par Git (jamais dans le code).
export const PW = /Mot de passe[^:]*:\s*(\S+)/.exec(readFileSync(new URL('../../demo-identifiants.local', import.meta.url), 'utf8'))[1]
const REF = process.env.SUPABASE_PROJECT_REF, TOK = process.env.SUPABASE_ACCESS_TOKEN
export const sql = async (q) => { const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, { method: 'POST', headers: { Authorization: `Bearer ${TOK}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: q }) }); const t = await r.text(); if (!r.ok) throw new Error(t); return JSON.parse(t) }
export async function startVite(dir, port) {
  const server = spawn('node', ['node_modules/.bin/vite', '--port', String(port), '--strictPort'], { cwd: dir, stdio: 'ignore' })
  process.on('exit', () => server.kill())
  const base = `http://127.0.0.1:${port}`
  for (let i = 0; ; i++) { try { if ((await fetch(base)).ok) break } catch {} if (i > 80) throw new Error('vite'); await new Promise((r) => setTimeout(r, 500)) }
  return { server, base }
}
export function reporter() {
  const res = []
  return { res, check: (n, ok, d = '') => { res.push(!!ok); console.log((ok ? 'OK   ' : 'ÉCHEC') + ' ' + n + (ok ? '' : ' → ' + d)) }, done: () => { console.log(res.every(Boolean) ? '\nTOUT PASSE' : '\nDES CONTRÔLES ÉCHOUENT'); return res.every(Boolean) } }
}
export async function login(browser, base, email, size = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport: size, locale: 'fr-FR' }); const page = await ctx.newPage()
  const errors = []; page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(base + '/connexion'); await page.getByLabel('Adresse e-mail').fill(email); await page.getByLabel('Mot de passe').fill(PW)
  await page.getByRole('button', { name: 'Se connecter' }).click(); await page.waitForURL((u) => !u.pathname.startsWith('/connexion'), { timeout: 20000 })
  return { ctx, page, errors }
}
export const axeBad = async (page) => (await new AxeBuilder({ page }).analyze()).violations.filter((v) => ['critical', 'serious'].includes(v.impact))
export const noOverflow = (page) => page.evaluate(() => !(document.documentElement.scrollWidth > document.documentElement.clientWidth + 1))

// Liste de choix du design system (remplace les listes natives) : on ouvre le bouton libellé, puis on clique le choix.
export const pickOption = async (scope, label, option) => {
  await scope.getByLabel(label, { exact: true }).click()
  const page = typeof scope.page === 'function' ? scope.page() : scope
  await page.getByRole('menuitemradio', { name: option, exact: true }).click()
}
// Calendrier du design system : ouvre le champ date et choisit le jour (aaaa-mm-jj) en naviguant mois par mois.
export const pickDate = async (scope, label, iso) => {
  const page = typeof scope.page === 'function' ? scope.page() : scope
  await scope.getByLabel(label, { exact: true }).click()
  const [y, m, d] = iso.split('-').map(Number)
  const target = new Date(y, m - 1, d)
  const name = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(target)
  for (let i = 0; i < 120 && (await page.getByRole('button', { name, exact: true }).count()) === 0; i++) {
    const heading = await page.getByRole('grid').first().getAttribute('aria-label')
    const shown = /([a-zéûô]+) (\d{4})/i.exec(heading ?? '')
    const months = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre']
    const current = Number(shown[2]) * 12 + months.indexOf(shown[1].toLowerCase())
    await page.getByRole('button', { name: current < y * 12 + m - 1 ? 'Mois suivant' : 'Mois précédent' }).click()
  }
  await page.getByRole('button', { name, exact: true }).click()
}

// Sprint en cours jetable pour un projet de démonstration : à effacer avec closeSprint à la fin du test.
export const openSprint = async (projectId, where) => {
  const [s] = await sql(`insert into public.sprints (project_id, status, start_date, end_date, started_at) values ('${projectId}', 'actif', current_date - 1, current_date + 12, now()) returning id, name`)
  if (where) await sql(`update public.tickets set sprint_id = '${s.id}' where project_id = '${projectId}' and (${where})`)
  return s
}
export const closeSprint = (sprint) => (sprint ? sql(`delete from public.sprints where id = '${sprint.id}'`).catch((e) => console.log('nettoyage sprint :', e.message)) : null)
