// UX-1 — moins de clics : assignation en 1 clic, cartes et lignes cliquables, vue mémorisée, contexte de la fiche ticket.
import { chromium, startVite, login, reporter, axeBad, noOverflow, sql, openSprint, closeSprint, ROOT } from './lib.mjs'
const { base, server } = await startVite(ROOT, 5205)
const { check, done } = reporter()
const browser = await chromium.launch()
const out = process.env.UX_CAPTURES ?? ''
const ids = []
let sprint = null
try {
  const [p] = await sql(`select p.id from public.projects p join public.profiles u on u.id = p.created_by where u.email like 'demo.%@kwark.education' and p.name = 'GoodGrades' limit 1`)
  const [karim] = await sql(`select id from public.profiles where email = 'demo.karim@kwark.education'`)
  const mk = async (title) => { const [t] = await sql(`insert into public.tickets (project_id, title, description, status, priority, source, requester_name, requester_email) values ('${p.id}', '${title}', 'Ticket jetable du test UX', 'a_faire', 'basse', 'interne', 'Test', 'test@kwark.education') returning id, ticket_number`); ids.push(t.id); return t }
  const a = await mk('ZZ clic A'); const b = await mk('ZZ clic B')
  sprint = await openSprint(p.id, `title like 'ZZ clic%'`)
  const assignee = async (t) => (await sql(`select assignee_id from public.tickets where id='${t.id}'`))[0].assignee_id
  const { ctx, page, errors } = await login(browser, base, 'demo.karim@kwark.education')
  await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('cockpit:')).forEach((k) => localStorage.removeItem(k)))
  const url = `/projets/${p.id}`
  // 1. Vue par défaut et mémorisation
  await page.goto(base + url); await page.getByRole('tab', { name: /Sprint actif/ }).waitFor({ timeout: 20000 })
  check('un projet avec un sprint en cours s’ouvre sur « Sprint actif »', (await page.getByRole('tab', { name: /Sprint actif/ }).getAttribute('aria-selected')) === 'true')
  await page.getByRole('tab', { name: /^Backlog/ }).click(); await page.waitForTimeout(300)
  await page.goto(base + url); await page.getByRole('tab', { name: /Backlog/ }).waitFor()
  check('la bascule est mémorisée : le projet rouvre sur le Backlog', (await page.getByRole('tab', { name: /^Backlog/ }).getAttribute('aria-selected')) === 'true')
  // 2. Backlog : assignation en un clic + ligne cliquable
  await page.goto(base + url + '?vue=backlog&q=ZZ%20clic'); await page.getByText('ZZ clic A').first().waitFor({ timeout: 20000 })
  await page.getByRole('button', { name: `M’assigner le ticket n° ${a.ticket_number}` }).click(); await page.waitForTimeout(1200)
  check('backlog : « M’assigner » en un clic (base)', (await assignee(a)) === karim.id)
  const retire = page.getByRole('button', { name: `Me retirer du ticket n° ${a.ticket_number}` })
  check('backlog : ma croix « Me retirer » est présente', (await retire.count()) === 1)
  await retire.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(1200)
  check('backlog : « Me retirer » au clavier (Entrée) retire l’assignation', (await assignee(a)) === null)
  // 3. Kanban : carte cliquable, assignation, contexte
  await page.goto(base + url + '?vue=kanban&q=ZZ%20clic'); await page.getByText('ZZ clic A').first().waitFor({ timeout: 20000 })
  await page.getByRole('button', { name: `M’assigner le ticket n° ${b.ticket_number}` }).click(); await page.waitForTimeout(1200)
  check('sprint : « M’assigner » sur la carte (base)', (await assignee(b)) === karim.id)
  await page.getByRole('button', { name: `Me retirer du ticket n° ${b.ticket_number}` }).click(); await page.waitForTimeout(1200)
  check('sprint : « Me retirer » sur la carte (base)', (await assignee(b)) === null)
  const card = page.getByRole('group', { name: new RegExp(`Ticket ${a.ticket_number} :`) })
  await card.click({ position: { x: 12, y: 40 } }); await page.waitForURL(new RegExp(`/projets/${p.id}/tickets/${a.ticket_number}$`), { timeout: 15000 })
  check('sprint : un clic n’importe où sur la carte ouvre /projets/{projet}/tickets/{n}', true)
  await page.getByRole('heading', { level: 1 }).first().waitFor(); await page.waitForTimeout(600)
  const crumbs = (await page.getByRole('navigation', { name: 'Fil d’Ariane' }).innerText()).replace(/\s+/g, ' ')
  check('fil d’Ariane « Projets › GoodGrades › #n »', crumbs.includes('Projets') && crumbs.includes('GoodGrades') && crumbs.includes(`#${a.ticket_number}`), crumbs)
  const cur = async (name) => (await page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name, exact: true }).getAttribute('aria-current')) === 'page'
  check('menu latéral : « Projets » et « GoodGrades » en surbrillance, pas « Tickets »', (await cur('Projets')) && (await cur('GoodGrades')) && !(await cur('Tickets')))
  const nav = page.getByRole('group', { name: 'Parcourir les tickets de cette vue' })
  check('précédent / suivant affichés (2 tickets dans la vue)', /\/ 2\s+dans le sprint/.test(await nav.innerText()))
  const next = (await nav.getByRole('button', { name: 'Ticket suivant' }).isEnabled()) ? 'Ticket suivant' : 'Ticket précédent'
  await nav.getByRole('button', { name: next }).click(); await page.waitForURL((u) => !u.pathname.endsWith('/' + a.ticket_number) && /\/tickets\/\d+$/.test(u.pathname), { timeout: 10000 })
  await page.getByRole('heading', { level: 1, name: /ZZ clic B/ }).waitFor({ timeout: 10000 }).catch(() => {})
  check('« ' + next + ' » ouvre l’autre ticket de la vue', /ZZ clic B/.test(await page.locator('h1').first().innerText()))
  await page.getByRole('navigation', { name: 'Fil d’Ariane' }).getByRole('link', { name: 'GoodGrades' }).click(); await page.waitForURL(/vue=kanban/)
  check('retour par le fil d’Ariane : même vue (sprint) et même filtre', page.url().includes('q=ZZ') && (await page.getByRole('tab', { name: /Sprint actif/ }).getAttribute('aria-selected')) === 'true', page.url())
  // 4. Clic molette = nouvel onglet
  await page.getByText('ZZ clic A').first().waitFor()
  const popup = ctx.waitForEvent('page', { timeout: 8000 })
  await page.getByRole('group', { name: new RegExp(`Ticket ${a.ticket_number} :`) }).click({ button: 'middle', position: { x: 12, y: 40 } })
  const np = await popup.catch(() => null)
  check('clic molette sur une carte : le ticket s’ouvre dans un nouvel onglet', !!np && new RegExp(`/projets/${p.id}/tickets/${a.ticket_number}`).test(np.url()), np?.url())
  if (np) await np.close()
  // 5. Page Tickets
  await page.goto(base + '/tickets?q=ZZ%20clic'); await page.getByText('ZZ clic A').first().waitFor({ timeout: 20000 })
  check('liste des tickets : la case « Assignés à moi » a disparu', (await page.getByLabel('Assignés à moi').count()) === 0)
  await page.getByRole('row').filter({ hasText: 'ZZ clic A' }).getByRole('cell').nth(1).click(); await page.waitForURL(new RegExp(`/tickets/${a.ticket_number}$`), { timeout: 10000 })
  await page.getByRole('navigation', { name: 'Fil d’Ariane' }).waitFor()
  check('liste : un clic sur la ligne ouvre la fiche ; menu « Tickets » en surbrillance ; fil « Tickets › #n »', (await cur('Tickets')) && !(await cur('Projets')) && (await page.getByRole('navigation', { name: 'Fil d’Ariane' }).innerText()).includes('Tickets'))
  await page.goBack(); await page.getByText('ZZ clic A').first().waitFor()
  check('retour du navigateur : même liste, même filtre', page.url().includes('q=ZZ'))
  // 6. Mon travail
  await sql(`update public.tickets set assignee_id='${karim.id}' where id='${a.id}'`)
  await page.goto(base + '/mon-travail'); await page.getByText('ZZ clic A').first().waitFor({ timeout: 20000 })
  await page.getByRole('group', { name: new RegExp(`Ticket ${a.ticket_number} :`) }).click({ position: { x: 12, y: 40 } }); await page.waitForURL(new RegExp(`/tickets/${a.ticket_number}$`))
  await page.getByRole('navigation', { name: 'Fil d’Ariane' }).waitFor()
  check('depuis « Mon travail » : seule l’entrée « Mon travail » est en surbrillance ; fil « Mon travail › #n »', (await cur('Mon travail')) && !(await cur('Tickets')) && (await page.getByRole('navigation', { name: 'Fil d’Ariane' }).innerText()).includes('Mon travail'))
  await page.getByRole('navigation', { name: 'Fil d’Ariane' }).getByRole('link', { name: 'Mon travail' }).click(); await page.waitForURL(/mon-travail/)
  await page.getByRole('button', { name: `Me retirer du ticket n° ${a.ticket_number}` }).click(); await page.waitForTimeout(1200)
  check('Mon travail : « Me retirer » sur la carte (base)', (await assignee(a)) === null)
  // 7. Fiche : Me retirer
  await sql(`update public.tickets set assignee_id='${karim.id}' where id='${b.id}'`)
  await page.goto(base + `/tickets/${b.ticket_number}`); await page.getByRole('group', { name: 'Actions du ticket' }).waitFor({ timeout: 20000 })
  await page.getByRole('group', { name: 'Actions du ticket' }).getByRole('button', { name: 'Me retirer' }).click(); await page.waitForTimeout(1200)
  check('fiche : bouton « Me retirer » quand le ticket est à moi', (await assignee(b)) === null)
  // 8. Cartes projet
  await page.goto(base + '/projets'); await page.getByRole('heading', { name: 'GoodGrades', level: 2 }).waitFor({ timeout: 20000 })
  await page.getByRole('button', { name: 'Actions du projet GoodGrades' }).click()
  const items = (await page.getByRole('menuitem').allInnerTexts()).map((x) => x.trim())
  check('carte projet : menu « ⋯ » avec « Modifier » (membre : pas d’archivage)', items[0] === 'Modifier' && !items.includes('Archiver'), JSON.stringify(items))
  await page.keyboard.press('Escape')
  await page.getByRole('heading', { name: 'GoodGrades', level: 2 }).click(); await page.waitForURL(new RegExp(`/projets/${p.id}`))
  check('carte projet : un clic ouvre le projet', true)
  // 9. Accessibilité et tailles
  await page.goto(base + url + '?vue=kanban&q=ZZ%20clic'); await page.getByText('ZZ clic A').first().waitFor()
  let bad = await axeBad(page); check('axe sur le Kanban : 0 violation critique/sérieuse', bad.length === 0, bad.map((v) => v.id + ':' + v.nodes.length).join(','))
  await page.goto(base + url + '?vue=backlog&q=ZZ%20clic'); await page.getByText('ZZ clic A').first().waitFor()
  bad = await axeBad(page); check('axe sur le Backlog : 0 violation critique/sérieuse', bad.length === 0, bad.map((v) => v.id + ':' + v.nodes.length).join(','))
  await page.goto(base + `/projets/${p.id}/tickets/${a.ticket_number}`); await page.getByRole('navigation', { name: 'Fil d’Ariane' }).waitFor({ timeout: 20000 })
  bad = await axeBad(page); check('axe sur la fiche (fil d’Ariane) : 0 violation critique/sérieuse', bad.length === 0, bad.map((v) => v.id + ':' + v.nodes.length).join(','))
  if (out) await page.screenshot({ path: out + 'lotE-fiche-1440.png' })
  check('aucune erreur JavaScript', errors.length === 0, errors.join('|'))
  await ctx.close()
  for (const [label, size] of [['tablette', { width: 768, height: 900 }], ['mobile', { width: 375, height: 800 }]]) {
    const s = await login(browser, base, 'demo.karim@kwark.education', size)
    for (const [what, path] of [['Kanban', url + '?vue=kanban'], ['Backlog', url + '?vue=backlog'], ['fiche ticket', `/projets/${p.id}/tickets/${a.ticket_number}`], ['projets', '/projets']]) {
      await s.page.goto(base + path); await s.page.waitForTimeout(1500)
      check(`${label} : ${what} sans débordement horizontal`, await noOverflow(s.page))
    }
    if (out) { await s.page.goto(base + url + '?vue=kanban'); await s.page.waitForTimeout(1200); await s.page.screenshot({ path: out + `lotE-kanban-${label}.png` }) }
    await s.ctx.close()
  }
  const h = await login(browser, base, 'demo.hugo@kwark.education')
  await h.page.goto(base + '/mes-demandes'); await h.page.waitForTimeout(1500)
  check('collaborateur : « Mes demandes » s’affiche toujours', (await h.page.getByRole('heading', { level: 1 }).count()) >= 1)
  await h.ctx.close()
} catch (e) { console.log('ERREUR', e.message); check('exécution du test', false, e.message) }
finally {
  await closeSprint(sprint)
  for (const id of ids) await sql(`delete from public.tickets where id='${id}'`).catch(() => {})
}
await browser.close(); server.kill()
process.exit(done() ? 0 : 1)
