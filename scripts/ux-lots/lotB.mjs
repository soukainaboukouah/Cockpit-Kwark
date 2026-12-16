// Lot B — corbeille : suppression réversible, confirmation par le numéro, « Annuler », page Corbeille.
import { chromium, startVite, login, reporter, axeBad, noOverflow, sql, ROOT } from './lib.mjs'
const { base, server } = await startVite(ROOT, 5198)
const { check, done } = reporter()
const browser = await chromium.launch()
const out = process.env.UX_CAPTURES ?? ''
let tid = null
try {
  // Ticket jetable dans un projet de démo (supprimé pour de bon à la fin).
  const [p] = await sql(`select p.id from public.projects p join public.profiles u on u.id = p.created_by where u.email like 'demo.%@kwark.education' and p.name = 'GoodGrades' limit 1`)
  const [t] = await sql(`insert into public.tickets (project_id, title, description, status, priority, source) values ('${p.id}', 'ZZ test corbeille', 'Ticket jetable du test UX', 'a_faire', 'basse', 'interne') returning id, ticket_number`)
  tid = t.id; const num = String(t.ticket_number)
  const { ctx, page, errors } = await login(browser, base, 'demo.karim@kwark.education')
  const rowFor = () => page.locator('tbody tr', { hasText: 'ZZ test corbeille' })
  const openList = async () => { await page.goto(base + '/tickets?q=ZZ+test+corbeille'); await page.getByRole('navigation', { name: 'Vues' }).waitFor({ timeout: 20000 }); await page.waitForTimeout(600) }
  const inTrash = async () => (await sql(`select deleted_at is not null as d from public.tickets where id='${tid}'`))[0]?.d
  await openList()
  // 1. Menu « ⋯ » : « Supprimer » en dernier
  const more = rowFor().getByRole('button', { name: /^Actions du ticket/ })
  await more.focus(); await page.keyboard.press('Enter')
  const items = (await page.getByRole('menuitem').allInnerTexts()).map((x) => x.trim())
  check('menu « ⋯ » : « Supprimer… » est en dernier', /^Supprimer/.test(items.at(-1) ?? ''), JSON.stringify(items))
  await page.getByRole('menuitem', { name: /^Supprimer/ }).click()
  // 2. Confirmation en tapant le numéro
  const confirm = page.getByRole('button', { name: 'Supprimer', exact: true })
  await confirm.waitFor()
  check('bouton « Supprimer » désactivé tant que le numéro n’est pas tapé', await confirm.isDisabled())
  const field = page.getByLabel(/Pour confirmer, tapez le numéro/)
  await field.fill(num + '0'); check('un mauvais numéro ne débloque pas le bouton', await confirm.isDisabled())
  const bad = await axeBad(page); check('axe sur la fenêtre de confirmation : 0 violation', bad.length === 0, bad.map((v) => v.id).join(','))
  await field.fill(num); check('le bon numéro débloque le bouton', await confirm.isEnabled())
  await confirm.click()
  await page.getByText(new RegExp(`Ticket n° ${num} supprimé`)).first().waitFor({ timeout: 8000 })
  check('ticket supprimé : retiré de la liste + enregistré en corbeille', (await rowFor().count()) === 0 && (await inTrash()) === true)
  // 3. Annuler depuis le toast
  await page.getByRole('button', { name: 'Annuler' }).first().click()
  await page.getByText(new RegExp(`Ticket n° ${num} restauré`)).first().waitFor({ timeout: 8000 })
  check('« Annuler » du toast : ticket restauré (base + liste)', (await inTrash()) === false && (await rowFor().count()) === 1)
  // 4. Supprimer à nouveau, puis page Corbeille
  await rowFor().getByRole('button', { name: /^Actions du ticket/ }).click(); await page.getByRole('menuitem', { name: /^Supprimer/ }).click()
  await page.getByLabel(/Pour confirmer, tapez le numéro/).fill(num); await page.getByRole('button', { name: 'Supprimer', exact: true }).click()
  await page.getByText(new RegExp(`Ticket n° ${num} supprimé`)).first().waitFor({ timeout: 8000 })
  await page.getByRole('link', { name: /^Corbeille/ }).click(); await page.waitForURL('**/tickets/corbeille')
  await page.getByRole('heading', { name: 'Corbeille', level: 1 }).waitFor(); await page.waitForTimeout(600)
  const tr = page.locator('tbody tr', { hasText: 'ZZ test corbeille' })
  check('page Corbeille : le ticket supprimé y figure avec le délai restant', (await tr.count()) === 1 && /Dans 30 jours|Dans 29 jours/.test(await tr.innerText()), await tr.allInnerTexts().then((x) => x.join('|')))
  check('membre : pas de « Supprimer définitivement » (réservé aux super admins)', (await page.getByRole('button', { name: /Supprimer définitivement/ }).count()) === 0)
  const bad2 = await axeBad(page); check('axe sur la corbeille : 0 violation critique/sérieuse', bad2.length === 0, bad2.map((v) => v.id + ':' + v.nodes.length).join(','))
  if (out) await page.screenshot({ path: out + 'lotB-1440.png', fullPage: true })
  // 5. Restaurer
  await tr.getByRole('button', { name: /^Restaurer/ }).click()
  await page.getByText(new RegExp(`Ticket n° ${num} restauré`)).first().waitFor({ timeout: 8000 })
  check('« Restaurer » : le ticket revient (base) et quitte la corbeille', (await inTrash()) === false && (await tr.count()) === 0)
  // 6. Fiche ticket : suppression avec numéro + retour liste
  await page.goto(base + `/tickets/${num}`); await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 15000 })
  await page.getByRole('button', { name: 'Autres actions du ticket' }).click(); await page.getByRole('menuitem', { name: /^Supprimer/ }).click()
  await page.getByLabel(/Pour confirmer, tapez le numéro/).fill(num); await page.getByRole('dialog').getByRole('button', { name: 'Supprimer', exact: true }).click()
  await page.waitForURL((u) => u.pathname === '/tickets' || u.pathname === '/projets' || !u.pathname.includes(num), { timeout: 10000 })
  check('fiche ticket : suppression réversible (en corbeille, pas effacé)', (await inTrash()) === true)
  await sql(`select public.restore_ticket('${tid}'::uuid)`).catch(() => {})
  // 7. États : vide + erreur
  await sql(`update public.tickets set deleted_at = null, deleted_by = null where id='${tid}'`).catch(() => {})
  await page.route('**/rpc/list_trash', (r) => r.abort()); await page.goto(base + '/tickets/corbeille')
  await page.getByRole('button', { name: 'Réessayer' }).waitFor({ timeout: 10000 }); check('corbeille : erreur réseau → message + « Réessayer »', true)
  await page.unroute('**/rpc/list_trash')
  check('aucune erreur JavaScript', errors.length === 0, errors.join('|'))
  await ctx.close()
  // 8. Collaborateur : pas d'accès
  const h = await login(browser, base, 'demo.hugo@kwark.education')
  await h.page.goto(base + '/tickets/corbeille'); await h.page.waitForTimeout(1500)
  check('collaborateur : /tickets/corbeille est inaccessible (redirigé)', !h.page.url().includes('/tickets/corbeille'), h.page.url())
  await h.ctx.close()
  for (const [label, size] of [['tablette', { width: 768, height: 900 }], ['mobile', { width: 375, height: 800 }]]) {
    const s = await login(browser, base, 'demo.karim@kwark.education', size)
    await s.page.goto(base + '/tickets/corbeille'); await s.page.getByRole('heading', { name: 'Corbeille', level: 1 }).waitFor({ timeout: 15000 }); await s.page.waitForTimeout(500)
    check(`${label} : corbeille sans débordement horizontal de la page`, await noOverflow(s.page))
    await s.ctx.close()
  }
} catch (e) { console.log('ERREUR', e.message); check('exécution du test', false, e.message) }
finally {
  if (tid) await sql(`select public.purge_ticket('${tid}'::uuid)`).catch(() => {})
  if (tid) await sql(`delete from public.tickets where id='${tid}'`).catch(() => {})
}
await browser.close(); server.kill()
process.exit(done() ? 0 : 1)
