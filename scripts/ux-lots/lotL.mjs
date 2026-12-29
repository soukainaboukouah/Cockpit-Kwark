// V2, lot 2 — sprints : création, démarrage, tableau du sprint (sous-tâches dépliables), clôture, rapport, droits.
import { chromium, startVite, login, reporter, axeBad, noOverflow, sql, pickOption, ROOT } from './lib.mjs'
const { base, server } = await startVite(ROOT, 5208)
const { check, done } = reporter()
const browser = await chromium.launch()
const out = process.env.UX_CAPTURES ?? ''
let pid = null
const sprintIds = []
const wait = (page, ms = 1300) => page.waitForTimeout(ms)
try {
  ;[{ id: pid }] = await sql(`select p.id from public.projects p join public.profiles u on u.id = p.created_by where u.email like 'demo.%@kwark.education' and p.name = 'GoodGrades' limit 1`)
  const [karim] = await sql(`select id from public.profiles where email = 'demo.karim@kwark.education'`)
  const mk = async (title, extra = '', cols = '') => {
    const [t] = await sql(`insert into public.tickets (project_id, title, description, status, priority, source${cols && ', ' + cols}) values ('${pid}', 'ZZ l ${title}', 'Ticket jetable du test UX', 'a_faire', 'normale', 'interne'${extra && ', ' + extra}) returning id, ticket_number as n`)
    return t
  }
  const story = await mk('Story', `'story', 5, '${karim.id}'`, 'issue_type, story_points, assignee_id')
  const bug = await mk('Bug', `'bug', 3`, 'issue_type, story_points')
  const libre = await mk('Sans estimation')
  const reste = await mk('Reste au backlog', '2', 'story_points')
  const s1 = await mk('Sous 1', `'sous_tache', '${story.id}'`, 'issue_type, parent_id')
  await mk('Sous 2', `'sous_tache', '${story.id}'`, 'issue_type, parent_id')
  await sql(`insert into public.ticket_links (source_id, target_id, kind) values ('${reste.id}', '${bug.id}', 'bloque')`)
  const get = async (t) => (await sql(`select status, sprint_id, position from public.tickets where id='${t.id}'`))[0]
  const sprints = async () => sql(`select id, name, goal, status, start_date::text, end_date::text, report from public.sprints where project_id='${pid}' order by created_at`)

  const { ctx, page, errors } = await login(browser, base, 'demo.karim@kwark.education')
  const main = page.locator('main')
  const table = page.getByRole('table', { name: /Tickets du projet/ })
  const block = (name) => table.getByRole('rowgroup', { name, exact: true })
  const row = (t) => table.getByRole('row').filter({ has: page.getByRole('button', { name: `Actions du ticket n° ${t.n}` }) })
  const dialog = page.getByRole('dialog')
  const shot = async (name) => { if (out) await page.screenshot({ path: out + `lotL-${name}.png`, fullPage: true }) }

  // 1. Aucun sprint : le projet s'ouvre sur le backlog ; l'onglet « Sprint actif » explique quoi faire
  await page.goto(base + `/projets/${pid}`); await table.waitFor({ timeout: 25000 })
  check('sans sprint actif, le projet s’ouvre sur le backlog', (await page.getByRole('tab', { name: 'Backlog' }).getAttribute('aria-selected')) === 'true')
  await page.getByRole('tab', { name: 'Sprint actif' }).click(); await wait(page, 500)
  check('onglet « Sprint actif » vide : message et bouton « Démarrer un sprint »', (await main.getByText('Aucun sprint actif').count()) === 1 && (await main.getByRole('button', { name: 'Démarrer un sprint' }).count()) === 1)
  await shot('vide')
  await main.getByRole('button', { name: 'Démarrer un sprint' }).click(); await wait(page)
  let list = await sprints(); sprintIds.push(...list.map((s) => s.id))
  check('« Démarrer un sprint » sans sprint prêt : crée « Sprint 1 » et mène au backlog', list.length === 1 && list[0].name === 'Sprint 1' && list[0].status === 'planifie' && (await block('Sprint 1').count()) === 1, JSON.stringify(list))
  check('sprint vide : « Démarrer le sprint » désactivé', await block('Sprint 1').getByRole('button', { name: 'Démarrer le sprint' }).isDisabled())

  // 2. Remplir le sprint : menu, glisser à la souris, actions groupées
  await row(story).getByRole('button', { name: `Actions du ticket n° ${story.n}` }).click()
  await page.getByRole('menuitem', { name: 'Déplacer vers Sprint 1' }).click(); await wait(page)
  check('menu « Déplacer vers Sprint 1 » (base), et les sous-tâches suivent', (await get(story)).sprint_id === list[0].id && (await get(s1)).sprint_id === list[0].id)
  await row(bug).scrollIntoViewIfNeeded()
  await page.getByLabel('Rechercher un ticket').fill('ZZ l'); await wait(page, 900)
  const handle = row(bug).getByRole('button', { name: `Déplacer le ticket n° ${bug.n}` })
  const drag = async (from, to) => {
    const a = await from.boundingBox(); const b = await to.boundingBox()
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down()
    await page.mouse.move(a.x + 6, a.y - 16, { steps: 6 }); await page.mouse.move(b.x + 60, b.y + b.height / 2, { steps: 14 }); await wait(page, 200); await page.mouse.up(); await wait(page, 1500)
  }
  await drag(handle, row(story))
  check('glisser à la souris du backlog vers le sprint (base)', (await get(bug)).sprint_id === list[0].id, JSON.stringify(await get(bug)))
  await page.getByRole('button', { name: 'Annuler' }).last().click(); await wait(page)
  check('« Annuler » le ramène dans le backlog (base)', (await get(bug)).sprint_id === null)
  for (const t of [bug, libre]) await row(t).getByLabel(`Sélectionner le ticket n° ${t.n}`).check()
  await page.getByRole('region', { name: 'Actions groupées' }).getByRole('button', { name: 'Déplacer vers' }).click(); await page.getByRole('menuitem', { name: 'Sprint 1' }).click(); await wait(page, 1600)
  check('action groupée « Déplacer vers Sprint 1 » (base)', (await get(bug)).sprint_id === list[0].id && (await get(libre)).sprint_id === list[0].id)
  await page.getByLabel('Rechercher un ticket').fill(''); await wait(page, 900)
  // Ordre dans le sprint, au clavier
  const h2 = row(bug).getByRole('button', { name: `Déplacer le ticket n° ${bug.n}` })
  await h2.focus(); await page.keyboard.press('Space'); await wait(page, 300); await page.keyboard.press('ArrowUp'); await wait(page, 300); await page.keyboard.press('Space'); await wait(page, 1500)
  check('ordre dans le sprint au clavier : le Bug passe devant la Story (base)', (await get(bug)).position !== null && (await get(bug)).position < (await get(story)).position, JSON.stringify([await get(bug), await get(story)]))
  const head = await block('Sprint 1').getByRole('row').first().innerText()
  check('en-tête du sprint : 3 tickets · 8 points · 1 non estimé', /3 tickets/.test(head) && /8 points/.test(head) && /1 non estimé/.test(head), head)
  await shot('backlog-planifie')

  // 3. Démarrer
  await block('Sprint 1').getByRole('button', { name: 'Démarrer le sprint' }).click(); await dialog.waitFor()
  let text = await dialog.innerText()
  check('fenêtre « Démarrer le sprint » : contenu et avertissement', /3 tickets/.test(text) && /8 points/.test(text) && /1 ticket n’est pas estimé/.test(text), text)
  check('durée proposée : 2 semaines', (await dialog.getByRole('button', { name: '2 semaines' }).getAttribute('aria-pressed')) === 'true')
  await dialog.getByRole('button', { name: '1 semaine' }).click()
  await dialog.getByLabel(/Objectif du sprint/).fill('Fiabiliser les bulletins')
  await shot('demarrer')
  let bad = await axeBad(page); check('axe : fenêtre « Démarrer »', bad.length === 0, bad.map((v) => v.id).join())
  await dialog.getByRole('button', { name: 'Démarrer', exact: true }).click(); await dialog.waitFor({ state: 'detached' }); await wait(page)
  list = await sprints()
  const days = (Date.parse(list[0].end_date) - Date.parse(list[0].start_date)) / 864e5
  check('sprint démarré (base) : actif, objectif, fin un jour ouvré dans la semaine', list[0].status === 'actif' && list[0].goal === 'Fiabiliser les bulletins' && days >= 3 && days <= 6 && ![0, 6].includes(new Date(list[0].end_date + 'T12:00Z').getUTCDay()), JSON.stringify(list[0]))
  check('le tableau du sprint s’ouvre', (await page.getByRole('tab', { name: 'Sprint actif' }).getAttribute('aria-selected')) === 'true' && (await main.getByRole('heading', { name: 'Sprint 1' }).count()) === 1)

  // 4. Tableau du sprint
  const card = (t) => page.getByRole('group', { name: new RegExp(`^Ticket ${t.n} :`) })
  check('3 cartes seulement : les sous-tâches ne sont pas des cartes', (await main.getByRole('group', { name: /^Ticket \d+ :/ }).count()) === 3 && (await card(s1).count()) === 0)
  check('carte bloquée : « Bloqué par #… »', (await card(bug).innerText()).includes(`Bloqué par #${reste.n}`), await card(bug).innerText())
  const fold = card(story).getByRole('button', { name: /sous-tâche/ })
  check('compteur « 0/2 », replié', (await fold.innerText()).includes('0/2') && (await fold.getAttribute('aria-expanded')) === 'false')
  await fold.focus(); await page.keyboard.press('Enter'); await wait(page, 300)
  check('déplié au clavier : les 2 sous-tâches dans la carte (sans saisir la carte)', (await fold.getAttribute('aria-expanded')) === 'true' && (await card(story).getByRole('link', { name: /ZZ l Sous/ }).count()) === 2)
  await card(story).getByRole('button', { name: new RegExp(`Statut du ticket n° ${s1.n}`) }).click(); await page.getByRole('menuitemradio', { name: 'Fait', exact: true }).click(); await wait(page)
  check('statut d’une sous-tâche changé depuis la carte (base), compteur « 1/2 »', (await get(s1)).status === 'fait' && (await fold.innerText()).includes('1/2'))
  await shot('sprint')
  bad = await axeBad(page); check('axe : tableau du sprint', bad.length === 0, bad.map((v) => v.id + ' ' + v.nodes[0]?.html.slice(0, 120)).join(' | '))
  const col = page.locator('section[aria-labelledby="col-fait"]')
  const a = await card(story).boundingBox(); const b = await col.boundingBox()
  await page.mouse.move(a.x + 14, a.y + 8); await page.mouse.down(); await page.mouse.move(a.x + 40, a.y + 20, { steps: 5 }); await page.mouse.move(b.x + b.width / 2, b.y + 120, { steps: 14 }); await page.mouse.up(); await wait(page, 1500)
  check('glisser une carte vers « Fait » (base)', (await get(story)).status === 'fait')
  check('la carte reste dépliée après son déplacement', (await card(story).getByRole('button', { name: /sous-tâche/ }).getAttribute('aria-expanded')) === 'true')
  text = await main.innerText()
  check('chiffres : 5 / 8 points, 1 sur 3 tickets', /5\s*\/ 8/.test(text) && /1 sur 3/.test(text), text.slice(0, 500))
  check('points par colonne', /5 pts/.test(await col.locator('h3').innerText()), await col.locator('h3').innerText())
  await page.getByLabel('Rechercher un ticket').fill('ZZ l Sous 2'); await wait(page, 900)
  check('chercher une sous-tâche garde la carte de son parent ; les chiffres ne bougent pas', (await main.getByRole('group', { name: /^Ticket \d+ :/ }).count()) === 1 && (await card(story).count()) === 1 && /1 sur 3/.test(await main.innerText()))
  await page.getByLabel('Rechercher un ticket').fill(''); await wait(page, 900)

  // 5. Fiche ticket : contexte et champ Sprint
  await card(bug).getByRole('link', { name: 'ZZ l Bug' }).click(); await page.getByRole('navigation', { name: 'Fil d’Ariane' }).waitFor({ timeout: 20000 }); await wait(page)
  check('fiche : retour « GoodGrades · Sprint 1 » et « / 3 dans le sprint »', (await page.getByRole('navigation', { name: 'Fil d’Ariane' }).innerText()).includes('· Sprint 1') && /\/ 3\s+dans le sprint/.test(await main.innerText()))
  await pickOption(main, 'Sprint', 'Backlog'); await wait(page)
  check('fiche : champ Sprint → Backlog (base)', (await get(bug)).sprint_id === null)
  await pickOption(main, 'Sprint', 'Sprint 1'); await wait(page)
  await page.getByRole('tab', { name: 'Historique' }).click(); await wait(page, 700)
  check('historique : changement de sprint écrit', /Ajouté au sprint « Sprint 1 »/.test(await main.innerText()))
  await page.goto(base + `/projets/${pid}/tickets/${s1.n}`); await page.getByText('Une sous-tâche suit son ticket parent.').waitFor({ timeout: 20000 })
  check('fiche d’une sous-tâche : sprint en lecture seule', true)

  // 6. Modifier, sprint suivant, nouveau ticket
  await page.goto(base + `/projets/${pid}`); await main.getByRole('heading', { name: 'Sprint 1' }).waitFor({ timeout: 20000 })
  check('avec un sprint actif, le projet s’ouvre sur son tableau', (await page.getByRole('tab', { name: 'Sprint actif' }).getAttribute('aria-selected')) === 'true')
  await main.getByRole('button', { name: 'Modifier le sprint' }).click(); await dialog.getByLabel('Nom du sprint').fill(''); await dialog.getByRole('button', { name: 'Enregistrer' }).click()
  check('modifier : nom vide refusé sous le champ', (await dialog.getByText('Donnez un nom au sprint.').count()) === 1)
  await dialog.getByLabel('Nom du sprint').fill('Sprint 1'); await dialog.getByLabel(/Objectif/).fill('Objectif revu'); await dialog.getByRole('button', { name: 'Enregistrer' }).click(); await dialog.waitFor({ state: 'detached' }); await wait(page)
  check('modifier le sprint (base)', (await sprints())[0].goal === 'Objectif revu')
  await page.getByRole('button', { name: 'Nouveau ticket' }).click(); await dialog.getByLabel('Titre').fill('ZZ l Ajouté'); await dialog.getByRole('button', { name: 'Créer le ticket' }).click(); await dialog.waitFor({ state: 'detached' }); await wait(page)
  check('nouveau ticket depuis le tableau : rangé dans le sprint (base)', (await sql(`select sprint_id from public.tickets where title='ZZ l Ajouté'`))[0]?.sprint_id === list[0].id)
  await page.getByRole('tab', { name: 'Backlog' }).click(); await page.getByRole('button', { name: 'Créer un sprint' }).click(); await wait(page)
  list = await sprints(); sprintIds.push(...list.map((s) => s.id))
  check('« Créer un sprint » : Sprint 2, à démarrer après le Sprint 1', list[1]?.name === 'Sprint 2' && /À démarrer après/.test(await block('Sprint 2').innerText()) && (await block('Sprint 2').getByRole('button', { name: 'Démarrer le sprint' }).count()) === 0)
  await shot('backlog-actif')
  bad = await axeBad(page); check('axe : backlog par sprint', bad.length === 0, bad.map((v) => v.id + ' ' + v.nodes[0]?.html.slice(0, 120)).join(' | '))
  const cells = await table.evaluate((t) => [...t.querySelectorAll('[role=cell]')].filter((c) => c.scrollWidth > c.clientWidth + 2).map((c) => c.innerText.slice(0, 40)))
  check('backlog : rien ne déborde de sa colonne', cells.length === 0, cells.join(' | '))

  // 7. Trois tailles d'écran
  for (const [label, size] of [['tablette', { width: 768, height: 1024 }], ['mobile', { width: 375, height: 800 }]]) {
    const s = await login(browser, base, 'demo.karim@kwark.education', size)
    for (const vue of ['sprint', 'backlog']) {
      await s.page.goto(base + `/projets/${pid}?vue=${vue}`); await s.page.getByText('ZZ l Bug').first().waitFor({ timeout: 20000 }); await wait(s.page)
      check(`${label} : ${vue} sans débordement`, await noOverflow(s.page))
      bad = await axeBad(s.page); check(`${label} : axe ${vue}`, bad.length === 0, bad.map((v) => v.id).join())
      if (out) await s.page.screenshot({ path: out + `lotL-${vue}-${label}.png`, fullPage: true })
    }
    await s.page.goto(base + `/projets/${pid}?vue=sprint`); await s.page.getByRole('button', { name: 'Terminer le sprint' }).click(); await s.page.getByRole('dialog').waitFor()
    check(`${label} : fenêtre « Terminer » sans débordement`, await noOverflow(s.page))
    if (out) await s.page.screenshot({ path: out + `lotL-terminer-${label}.png` })
    await s.ctx.close()
  }

  // 8. Terminer
  await sql(`insert into public.time_entries (user_id, project_id, ticket_id, work_date, duration_minutes) values ('${karim.id}', '${pid}', '${story.id}', (select start_date from public.sprints where id='${list[0].id}'), 90)`)
  await page.getByRole('tab', { name: 'Sprint actif' }).click(); await main.getByRole('button', { name: 'Terminer le sprint' }).click(); await dialog.waitFor()
  text = await dialog.innerText()
  check('fenêtre « Terminer » : 1 terminé (5 points), 3 non terminés, trois destinations', /1 ticket/.test(text) && /5 points/.test(text) && /les 3 tickets non terminés/.test(text) && (await dialog.getByRole('radio').count()) === 3 && /Créé automatiquement : Sprint 3/.test(text), text)
  check('le prochain sprint est choisi d’avance', await dialog.getByRole('radio', { name: /^Sprint 2/ }).isChecked())
  await shot('terminer')
  bad = await axeBad(page); check('axe : fenêtre « Terminer »', bad.length === 0, bad.map((v) => v.id).join())
  await dialog.getByRole('button', { name: 'Terminer le sprint' }).click(); await page.waitForURL(/\/sprints\//, { timeout: 15000 }); await main.getByRole('heading', { name: /Rapport · Sprint 1/ }).waitFor()
  list = await sprints()
  check('sprint terminé (base) ; les tickets non terminés passent au Sprint 2, le fait reste', list[0].status === 'termine' && (await get(bug)).sprint_id === list[1].id && (await get(libre)).sprint_id === list[1].id && (await get(story)).sprint_id === list[0].id)
  text = await main.innerText()
  check('rapport : 5 / 8 points, 1 sur 4 tickets, 1,5 h, « Déplacés vers Sprint 2 »', /5\s*\/ 8/.test(text) && /1 sur 4/.test(text) && /1,5 h|1 h 30/.test(text) && /Déplacés vers « Sprint 2 »/.test(text), text)
  await shot('rapport')
  bad = await axeBad(page); check('axe : rapport', bad.length === 0, bad.map((v) => v.id).join())
  await main.getByRole('link', { name: /Backlog/ }).click(); await table.waitFor()
  check('backlog : le Sprint 1 est dans « Sprints terminés » avec son rapport', (await main.getByRole('link', { name: /Voir le rapport de « Sprint 1 »/ }).count()) === 1)

  // 9. Supprimer un sprint planifié : ses tickets reviennent au backlog
  await block('Sprint 2').getByRole('button', { name: /Actions du sprint/ }).click(); await page.getByRole('menuitem', { name: /Supprimer le sprint/ }).click(); await dialog.waitFor()
  await dialog.getByRole('button', { name: 'Supprimer le sprint' }).click(); await dialog.waitFor({ state: 'detached' }); await wait(page)
  check('supprimer un sprint planifié : tickets gardés, de retour au backlog (base)', (await sprints()).length === 1 && (await get(bug)).sprint_id === null)
  check('aucune erreur JavaScript', errors.length === 0, errors.join(' | '))
  await ctx.close()

  // 10. Collaborateur et membre d'un autre projet : rien
  for (const [who, mail] of [['collaborateur', 'demo.hugo@kwark.education'], ['membre d’un autre projet', 'demo.lea@kwark.education']]) {
    const s = await login(browser, base, mail)
    await s.page.goto(base + `/projets/${pid}/sprints/${list[0].id}`); await wait(s.page, 2500)
    check(`${who} : ne voit pas le rapport du sprint`, !/Fiabiliser|Objectif revu|ZZ l /.test(await s.page.locator('main').innerText()))
    await s.ctx.close()
  }
} catch (e) { console.log('ERREUR', e.message); check('exécution du test', false, e.message) }
finally {
  if (pid) {
    await sql(`delete from public.time_entries where ticket_id in (select id from public.tickets where project_id='${pid}' and title like 'ZZ l %');
      delete from public.tickets where project_id='${pid}' and title like 'ZZ l %'`).catch((e) => console.log('NETTOYAGE', e.message))
    if (sprintIds.length) await sql(`delete from public.sprints where id in (${[...new Set(sprintIds)].map((i) => `'${i}'`).join(',')})`).catch((e) => console.log('NETTOYAGE', e.message))
    // L'ordre manuel posé par le test sur les autres tickets est remis à zéro.
    await sql(`update public.tickets set position = null where project_id = '${pid}'`).catch(() => {})
  }
}
await browser.close(); server.kill()
process.exit(done() ? 0 : 1)
