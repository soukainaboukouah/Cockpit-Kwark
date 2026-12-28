// Lot J — « Mon travail » et Kanban des projets avec de gros volumes (30 tickets dans une colonne).
import { chromium, startVite, login, reporter, axeBad, noOverflow, sql, ROOT } from './lib.mjs'
const { base, server } = await startVite(ROOT, 5202)
const { check, done } = reporter()
const browser = await chromium.launch()
let karimId = null
let projectId = null
// Même règle de tri que l'application (urgente, puis échéance, puis création).
const compareWork = (a, b) => {
  const u = (t) => (t.priority === 'urgente' ? 0 : 1)
  const due = a.due_date && b.due_date ? a.due_date.localeCompare(b.due_date) : a.due_date ? -1 : b.due_date ? 1 : 0
  return u(a) - u(b) || due || a.created_at.localeCompare(b.created_at)
}
try {
  const [karim] = await sql(`select id from public.profiles where email = 'demo.karim@kwark.education'`)
  karimId = karim.id
  const [p] = await sql(`select p.id from public.projects p where p.name = 'GoodGrades' and exists (select 1 from public.project_members m where m.project_id = p.id and m.user_id = '${karimId}') limit 1`)
  projectId = p.id

  // 30 tickets « En cours » assignés à Karim (3 urgents, 1 haute avec échéance, le reste normal) + 4 tickets faits récemment.
  const rows = []
  for (let n = 1; n <= 30; n++) {
    const nn = String(n).padStart(2, '0')
    const priority = [7, 12, 21].includes(n) ? 'urgente' : n === 3 ? 'haute' : 'normale'
    const due = n === 21 ? `'2027-01-15'` : n === 7 ? `'2027-02-01'` : n === 3 ? `'2027-01-05'` : 'null'
    rows.push(`('${projectId}', 'ZZ Gros volume ${nn}', 'Ticket jetable du test UX', 'en_cours', '${priority}', 'interne', '${karimId}', ${due}, now() - interval '${100 - n} minutes')`)
  }
  await sql(`insert into public.tickets (project_id, title, description, status, priority, source, assignee_id, due_date, created_at) values ${rows.join(',')}`)
  for (let n = 1; n <= 4; n++) {
    await sql(`insert into public.tickets (project_id, title, description, status, priority, source, assignee_id) values ('${projectId}', 'ZZ Gros volume fait ${n}', 'Ticket jetable du test UX', 'fait', 'basse', 'interne', '${karimId}')`)
  }
  const mine = await sql(`select title, priority, due_date::text as due_date, created_at::text as created_at from public.tickets where assignee_id = '${karimId}' and status = 'en_cours' and deleted_at is null`)
  const expected = [...mine].sort(compareWork).slice(0, 5).map((t) => t.title)
  const total = mine.length

  const { ctx, page, errors } = await login(browser, base, 'demo.karim@kwark.education')
  await page.evaluate((id) => Object.keys(localStorage).filter((k) => k.includes(id) && (k.startsWith('kboard:vue-travail:') || k.startsWith('kboard:travail-fait:'))).forEach((k) => localStorage.removeItem(k)), karimId)
  const heading = page.getByRole('heading', { level: 1 })
  const col = (label) => page.getByRole('region', { name: label })
  await page.goto(base + '/mon-travail'); await page.getByRole('heading', { name: 'Mes tickets' }).waitFor({ timeout: 20000 }); await page.waitForTimeout(1500)

  // 1. Cartes compactes, 5 premières, lien « + N autres »
  const enCours = col('En cours')
  const cards = enCours.getByRole('group', { name: /^Ticket \d+ :/ })
  check('colonne « En cours » : seulement 5 cartes affichées', (await cards.count()) === 5, String(await cards.count()))
  check(`compteur de la colonne = ${total} (tous les tickets, pas seulement les 5 affichés)`, (await enCours.locator('h3').innerText()).includes(String(total)), await enCours.locator('h3').innerText())
  const titles = []
  for (let i = 0; i < 5; i++) titles.push(((await cards.nth(i).getAttribute('aria-label')) ?? '').replace(/^Ticket \d+ : /, ''))
  check('tri : urgente d’abord, puis échéance la plus proche, puis création la plus ancienne', titles.join('|') === expected.join('|'), `${titles.join(' | ')} ≠ ${expected.join(' | ')}`)
  const more = enCours.getByRole('link', { name: /autres/ })
  check(`lien « + ${total - 5} autres » vers la liste filtrée (assignés à moi + En cours)`, (await more.count()) === 1 && (await more.innerText()).includes(`+ ${total - 5} autres`) && (await more.getAttribute('href')) === '/tickets?assigne=moi&statut=en_cours&type=hors_epic', await more.first().getAttribute('href'))
  const titleBox = await cards.first().locator('a').first().boundingBox()
  const lineClamp = await cards.first().locator('a').first().evaluate((el) => getComputedStyle(el).webkitLineClamp || getComputedStyle(el).getPropertyValue('-webkit-line-clamp'))
  check('titre limité à 2 lignes (line-clamp)', lineClamp === '2' || (titleBox && titleBox.height < 60), `${lineClamp} / ${titleBox?.height}`)
  await more.click(); await page.waitForURL(/\/tickets\?/); await page.waitForTimeout(800)
  check('le lien ouvre la liste Tickets avec les filtres « moi » et « En cours »', page.url().includes('assigne=moi') && page.url().includes('statut=en_cours'), page.url())
  await page.goBack(); await page.getByRole('heading', { name: 'Mes tickets' }).waitFor(); await page.waitForTimeout(800)

  // 2. Temps passé et action au survol et au clavier
  const first = col('En cours').getByRole('group', { name: /^Ticket \d+ :/ }).first()
  const actionOf = (c) => c.locator('xpath=..').locator('button, a').filter({ hasText: /Saisir|Ouvrir|Démarrer|Rouvrir/ }).first()
  await first.scrollIntoViewIfNeeded()
  const row = first.locator('xpath=..')
  const rowOpacity = () => row.locator('div.absolute').first().evaluate((el) => getComputedStyle(el).opacity).catch(() => null)
  check('au repos : la ligne « temps passé / action » est masquée visuellement (survol)', (await rowOpacity()) === '0', String(await rowOpacity()))
  await first.hover(); await page.waitForTimeout(400)
  check('au survol : temps passé et action visibles', (await rowOpacity()) === '1', String(await rowOpacity()))
  await page.mouse.move(5, 5)
  await row.getByRole('link', { name: /Saisir/ }).first().focus(); await page.waitForTimeout(300)
  check('au focus clavier de l’action : la ligne devient visible', (await rowOpacity()) === '1', String(await rowOpacity()))
  check('la ligne montre le temps passé (« h passées » ou « Pas d’heures »)', /passées|Pas d’heures/.test(await row.innerText()), await row.innerText())

  // 3. Colonne « Fait » repliée, état mémorisé
  const fait = col('Fait')
  check('« Fait » est repliée par défaut avec son compteur écrit', (await fait.getByText(/faits? ces 14 derniers jours/).count()) === 1 && (await fait.getByRole('group', { name: /^Ticket/ }).count()) === 0)
  await fait.getByRole('button', { name: /Afficher/ }).click(); await page.waitForTimeout(500)
  check('« Afficher » déplie la colonne (cartes visibles, bouton « Replier »)', (await fait.getByRole('group', { name: /^Ticket/ }).count()) >= 1 && (await fait.getByRole('button', { name: /Replier/ }).count()) === 1)
  await page.reload(); await page.getByRole('heading', { name: 'Mes tickets' }).waitFor(); await page.waitForTimeout(1200)
  check('l’état déplié est mémorisé après rechargement', (await col('Fait').getByRole('button', { name: /Replier/ }).count()) === 1)
  await col('Fait').getByRole('button', { name: /Replier/ }).click(); await page.reload(); await page.getByRole('heading', { name: 'Mes tickets' }).waitFor(); await page.waitForTimeout(1200)
  check('l’état replié est mémorisé après rechargement', (await col('Fait').getByText(/faits? ces 14 derniers jours/).count()) === 1)

  // 4. Bascule Kanban / Liste mémorisée
  await page.getByRole('tab', { name: 'Liste' }).click(); await page.waitForTimeout(600)
  check('vue Liste : groupes par statut (En cours, À faire, Bloqué, Fait)', (await page.getByRole('button', { name: /^En cours/ }).count()) >= 1 && (await page.getByRole('button', { name: /^Fait/ }).count()) >= 1)
  const listRows = await page.locator('#vue-travail-panel-liste a[href^="/tickets/"]').count()
  check('vue Liste : lignes compactes et cliquables', listRows >= 5, String(listRows))
  await page.reload(); await page.getByRole('heading', { name: 'Mes tickets' }).waitFor(); await page.waitForTimeout(1000)
  check('le choix « Liste » est mémorisé après rechargement', (await page.getByRole('tab', { name: 'Liste' }).getAttribute('aria-selected')) === 'true')
  await page.getByRole('tab', { name: 'Kanban' }).click(); await page.waitForTimeout(400)
  check('retour au Kanban', (await page.getByRole('tab', { name: 'Kanban' }).getAttribute('aria-selected')) === 'true' && (await col('En cours').count()) === 1)

  // 5. Kanban d'un projet : hauteur fixe, défilement interne, en-tête collé
  await page.goto(base + `/projets/${projectId}?vue=kanban`); await page.locator('section[aria-labelledby="col-en_cours"]').waitFor({ timeout: 20000 }); await page.waitForTimeout(1500)
  const pc = page.locator('section[aria-labelledby="col-en_cours"]')
  const metrics = await page.evaluate(() => {
    const s = document.querySelector('section[aria-labelledby="col-en_cours"]'); const sc = s.querySelector('div.overflow-y-auto')
    return { colH: s.getBoundingClientRect().height, scrollH: sc.scrollHeight, clientH: sc.clientHeight, win: window.innerHeight, docH: document.documentElement.scrollHeight }
  })
  check('colonne à hauteur fixe : plus petite que la fenêtre', metrics.colH <= metrics.win, JSON.stringify(metrics))
  check('la liste de la colonne défile en interne (contenu plus haut que la colonne)', metrics.scrollH > metrics.clientH + 20, JSON.stringify(metrics))
  check('la page ne s’allonge pas (hauteur du document ≤ fenêtre + marge)', metrics.docH <= metrics.win + 8, JSON.stringify(metrics))
  await pc.locator('div.overflow-y-auto').evaluate((el) => { el.scrollTop = el.scrollHeight })
  await page.waitForTimeout(300)
  const heads = await page.evaluate(() => {
    const s = document.querySelector('section[aria-labelledby="col-en_cours"]'); const sc = s.querySelector('div.overflow-y-auto'); const h = s.querySelector('h3')
    return { top: Math.round(h.getBoundingClientRect().top), scTop: Math.round(sc.getBoundingClientRect().top), pos: getComputedStyle(h).position, visible: h.getBoundingClientRect().bottom > sc.getBoundingClientRect().top }
  })
  check('en-tête de colonne collé (sticky) et visible après défilement, compteur compris', heads.pos === 'sticky' && heads.visible && Math.abs(heads.top - heads.scTop) <= 2, JSON.stringify(heads))
  check('le compteur reste affiché dans l’en-tête collé', /\b3\d\b/.test(await pc.locator('h3').innerText()), await pc.locator('h3').innerText())

  // 6. Glisser-déposer pendant le défilement : clavier puis souris
  const status = async (t) => (await sql(`select status from public.tickets where title = '${t}' and project_id = '${projectId}'`))[0].status
  const card30 = page.getByRole('group', { name: /ZZ Gros volume 30$/ })
  await card30.scrollIntoViewIfNeeded(); await card30.focus(); await page.keyboard.press('Space'); await page.waitForTimeout(300); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(300); await page.keyboard.press('Space'); await page.waitForTimeout(1500)
  check('déplacement au clavier d’une carte du bas de la colonne défilée (→ Bloqué)', (await status('ZZ Gros volume 30')) === 'bloque', await status('ZZ Gros volume 30'))
  await pc.locator('div.overflow-y-auto').evaluate((el) => { el.scrollTop = el.scrollHeight }); await page.waitForTimeout(400)
  const card29 = page.getByRole('group', { name: /ZZ Gros volume 29$/ })
  await card29.scrollIntoViewIfNeeded(); const b = await card29.boundingBox()
  const target = await page.locator('section[aria-labelledby="col-a_faire"]').boundingBox()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down()
  await page.mouse.move(b.x + 10, b.y - 20, { steps: 6 }); await page.mouse.move(target.x + target.width / 2, target.y + 120, { steps: 14 }); await page.mouse.up(); await page.waitForTimeout(1500)
  check('glisser-déposer à la souris depuis une colonne défilée (→ À faire)', (await status('ZZ Gros volume 29')) === 'a_faire', await status('ZZ Gros volume 29'))

  // 7. Accessibilité et trois tailles d'écran
  for (const [name, url] of [['Mon travail · Kanban', '/mon-travail'], ['Mon travail · Liste', '/mon-travail'], ['Kanban du projet', `/projets/${projectId}?vue=kanban`]]) {
    for (const [label, size] of [['ordinateur', { width: 1440, height: 900 }], ['tablette', { width: 768, height: 1024 }], ['mobile', { width: 375, height: 800 }]]) {
      const s = await login(browser, base, 'demo.karim@kwark.education', size)
      if (name.endsWith('Liste')) await s.page.evaluate((id) => localStorage.setItem(`kboard:vue-travail:${id}`, 'liste'), karimId)
      await s.page.goto(base + url); await s.page.waitForTimeout(2500)
      await s.page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 20000 })
      const bad = await axeBad(s.page)
      check(`${name} · ${label} : aucune violation axe grave`, bad.length === 0, bad.map((v) => v.id + ' ' + v.nodes[0]?.html.slice(0, 90)).join(' | '))
      check(`${name} · ${label} : pas de défilement horizontal de la page`, await noOverflow(s.page))
      if (name === 'Kanban du projet') {
        const m = await s.page.evaluate(() => ({ docH: document.documentElement.scrollHeight, win: window.innerHeight }))
        if (size.width >= 768) check(`${name} · ${label} : la page ne s’allonge pas`, m.docH <= m.win + 8, JSON.stringify(m))
      }
      check(`${name} · ${label} : aucune erreur JavaScript`, s.errors.length === 0, s.errors.join(' | '))
      await s.page.evaluate((id) => localStorage.removeItem(`kboard:vue-travail:${id}`), karimId)
      await s.ctx.close()
    }
  }
  check('aucune erreur JavaScript pendant le parcours', errors.length === 0, errors.join(' | '))
  await ctx.close()
} finally {
  if (projectId) await sql(`delete from public.tickets where project_id = '${projectId}' and title like 'ZZ Gros volume%'`).catch(() => {})
  await browser.close(); server.kill()
}
process.exit(done() ? 0 : 1)
