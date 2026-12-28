// V2, lot 1 — types de ticket, story points, Epics, sous-tickets, tickets liés, corbeille en cascade.
import { chromium, startVite, login, reporter, axeBad, noOverflow, sql, pickOption, openSprint, closeSprint, ROOT } from './lib.mjs'
const { base, server } = await startVite(ROOT, 5203)
const { check, done } = reporter()
const browser = await chromium.launch()
const out = process.env.UX_CAPTURES ?? ''
let pid = null
let sprint = null
const wait = (page, ms = 1200) => page.waitForTimeout(ms)
try {
  ;[{ id: pid }] = await sql(`select p.id from public.projects p join public.profiles u on u.id = p.created_by where u.email like 'demo.%@kwark.education' and p.name = 'GoodGrades' limit 1`)
  const [hugo] = await sql(`select id from public.profiles where email = 'demo.hugo@kwark.education'`)
  const get = async (title) => (await sql(`select id, ticket_number as n, issue_type, story_points, parent_id, status, deleted_at from public.tickets where project_id='${pid}' and title='${title}'`))[0]
  const { ctx, page, errors } = await login(browser, base, 'demo.karim@kwark.education')
  const chips = (name) => page.getByRole('group', { name, exact: true })
  const open = async (n) => { await page.goto(base + `/projets/${pid}/tickets/${n}`); await page.getByRole('heading', { level: 1 }).waitFor({ timeout: 20000 }); await page.getByRole('heading', { name: /Tickets liés/ }).waitFor(); await wait(page, 900) }

  // 1. Epics au-dessus du backlog
  await page.goto(base + `/projets/${pid}?vue=backlog`)
  await page.getByRole('button', { name: 'Créer une Epic' }).click({ timeout: 25000 })
  await page.getByLabel('Titre de la nouvelle Epic').fill('ZZ k Epic'); await page.keyboard.press('Enter'); await wait(page, 1500)
  const epic = await get('ZZ k Epic')
  check('« Créer une Epic » : enregistrée avec le type Epic (base)', epic?.issue_type === 'epic', JSON.stringify(epic))
  await page.keyboard.press('Escape')
  // 2. Création d'une Story rattachée à l'Epic, avec ses points
  await page.goto(base + `/projets/${pid}?nouveau=1`)
  const form = page.getByRole('dialog'); await form.waitFor({ timeout: 20000 }); await wait(page, 800)
  await form.getByLabel('Titre').fill('ZZ k Story')
  await pickOption(form, 'Type', 'Story'); await pickOption(form, 'Story points', '5'); await pickOption(form, 'Epic', 'ZZ k Epic')
  if (out) await page.screenshot({ path: out + 'lotK-creation.png' })
  await form.getByRole('button', { name: /^Créer/ }).click(); await wait(page, 1800)
  const story = await get('ZZ k Story')
  check('création : type Story, 5 points et Epic enregistrés (base)', story?.issue_type === 'story' && story.story_points === 5 && story.parent_id === epic.id, JSON.stringify(story))

  // 3. Fiche de la Story : fil parent, points, sous-tickets
  await open(story.n)
  const parents = page.getByRole('navigation', { name: 'Tickets parents' })
  check('la fiche rappelle son Epic en tête', (await parents.getByRole('link', { name: `#${epic.n} · ZZ k Epic` }).count()) === 1)
  check('étiquettes : « Story » et « 5 points » enfoncées', (await chips('Type').getByRole('button', { name: 'Story' }).getAttribute('aria-pressed')) === 'true' && (await chips('Story points').getByRole('button', { name: '5 points' }).getAttribute('aria-pressed')) === 'true')
  await chips('Story points').getByRole('button', { name: '8 points' }).click(); await wait(page)
  check('story points modifiés en un clic (base)', (await get('ZZ k Story')).story_points === 8)
  await chips('Story points').getByRole('button', { name: 'À estimer' }).focus(); await page.keyboard.press('Enter'); await wait(page)
  check('clavier : « ? » remet « à estimer » (base vide)', (await get('ZZ k Story')).story_points === null)
  await page.getByRole('button', { name: 'Créer un sous-ticket' }).click()
  const childInput = page.getByLabel('Titre du nouveau sous-ticket')
  await childInput.fill('ZZ k Sous 1'); await page.keyboard.press('Enter'); await wait(page, 1500)
  await childInput.fill('ZZ k Sous 2'); await page.keyboard.press('Enter'); await wait(page, 1500)
  await page.keyboard.press('Escape')
  const s1 = await get('ZZ k Sous 1'), s2 = await get('ZZ k Sous 2')
  check('deux sous-tickets créés à la suite, rattachés à la Story (base)', [s1, s2].every((s) => s?.issue_type === 'sous_tache' && s.parent_id === story.id), JSON.stringify([s1, s2]))
  const list = page.getByRole('list', { name: /Sous-tickets/ })
  check('la liste affiche les deux sous-tickets', (await list.getByRole('listitem').count()) === 2)
  await list.getByRole('button', { name: new RegExp(`Statut du ticket n° ${s1.n}`) }).click(); await page.getByRole('menuitemradio', { name: 'Fait', exact: true }).click(); await wait(page, 1600)
  check('statut d’un sous-ticket modifié sur place (base)', (await get('ZZ k Sous 1')).status === 'fait')
  check('avancement écrit et barre à 1 sur 2', (await page.getByRole('heading', { name: 'Sous-tickets · 1 sur 2 terminé' }).count()) === 1 && (await page.getByRole('progressbar', { name: /Avancement/ }).getAttribute('aria-valuenow')) !== null)

  // 4. Tickets liés
  await sql(`insert into public.tickets (project_id, title, description, status, priority, source) values ('${pid}', 'ZZ k Autre', 'ZZ jetable', 'a_faire', 'normale', 'interne')`)
  const other = await get('ZZ k Autre')
  const link = async (relation, n) => {
    await page.getByRole('button', { name: 'Lier un ticket' }).click()
    const d = page.getByRole('dialog'); await d.waitFor()
    if (relation) await pickOption(d, `Le ticket n° ${story.n}…`, relation)
    await d.getByLabel('Rechercher un ticket').fill(String(n)); await wait(page, 1300)
    await d.getByRole('list', { name: 'Tickets trouvés' }).getByRole('button').filter({ hasText: `#${n} ` }).click(); await wait(page, 1300)
    return d
  }
  let d = await link(null, other.n)
  check('« Lier un ticket » : enregistré et la fenêtre se ferme', (await d.count()) === 0 && Number((await sql(`select count(*) n from public.ticket_links where source_id='${story.id}' and target_id='${other.id}' and kind='bloque'`))[0].n) === 1)
  const links = page.getByRole('list', { name: /Tickets liés/ })
  check('le lien « Bloque » s’affiche', /bloque/i.test(await links.innerText()), await links.innerText())
  d = await link(null, other.n)
  check('même lien une seconde fois : refusé avec un message clair', (await d.getByRole('alert').count()) === 1, 'aucun message')
  if (await d.getByRole('alert').count()) console.log('     message :', (await d.getByRole('alert').innerText()).trim())
  await page.keyboard.press('Escape'); await wait(page, 300)
  let bad = await axeBad(page); check('axe sur la fiche : 0 violation critique ou sérieuse', bad.length === 0, bad.map((v) => v.id + ':' + v.nodes.map((n) => n.target.join(' ')).slice(0, 2).join(';')).join(' | '))
  if (out) await page.screenshot({ path: out + 'lotK-fiche.png', fullPage: true })
  await open(other.n)
  check('l’autre ticket affiche tout seul « Est bloqué par »', /est bloqué par/i.test(await links.innerText()) && (await links.innerText()).includes(`#${story.n}`), await links.innerText())
  await links.getByRole('button', { name: /Supprimer le lien/ }).click(); await wait(page)
  check('supprimer le lien (base)', Number((await sql(`select count(*) n from public.ticket_links where source_id='${story.id}'`))[0].n) === 0)
  await page.getByRole('button', { name: 'Annuler', exact: true }).click(); await wait(page, 1500)
  check('« Annuler » remet le lien dans le même sens (base)', Number((await sql(`select count(*) n from public.ticket_links where source_id='${story.id}' and target_id='${other.id}' and kind='bloque'`))[0].n) === 1)

  // 5. Changement de type : une sous-tâche demande un parent
  await chips('Type').getByRole('button', { name: 'Sous-tâche' }).click()
  const pick = page.getByRole('dialog', { name: /Choisir le ticket parent/ }); await pick.waitFor()
  check('passer en sous-tâche demande d’abord le parent (rien d’enregistré avant)', (await get('ZZ k Autre')).issue_type === 'tache')
  await pick.getByLabel('Rechercher un ticket').fill('ZZ k Story'); await wait(page, 1300)
  await pick.getByRole('list', { name: 'Tickets trouvés' }).getByRole('button').first().click(); await wait(page, 1500)
  let o = await get('ZZ k Autre')
  check('type et parent enregistrés ensemble (base)', o.issue_type === 'sous_tache' && o.parent_id === story.id, JSON.stringify(o))
  check('fil complet : Epic › Story › sous-tâche', (await parents.getByRole('link').count()) === 2)
  await chips('Type').getByRole('button', { name: 'Tâche', exact: true }).click(); await wait(page, 1300)
  o = await get('ZZ k Autre'); check('redevenir Tâche détache du parent (base)', o.issue_type === 'tache' && o.parent_id === null)
  await open(story.n)
  await chips('Type').getByRole('button', { name: 'Epic', exact: true }).click(); await wait(page)
  check('une Story qui a des sous-tâches ne peut pas devenir Epic : refus expliqué', (await get('ZZ k Story')).issue_type === 'story' && (await page.locator('main').getByRole('alert').count()) >= 1)
  if (await page.locator('main').getByRole('alert').count()) console.log('     message :', (await page.locator('main').getByRole('alert').first().innerText()).trim())

  // 6. Backlog et tableau du sprint
  sprint = await openSprint(pid, `title = 'ZZ k Story'`)
  await sql(`update public.tickets set story_points = 8 where id='${story.id}'`)
  await page.goto(base + `/projets/${pid}?vue=backlog`)
  const table = page.getByRole('table', { name: /Tickets du projet/ }); await table.waitFor({ timeout: 20000 }); await wait(page)
  const row = (n) => table.getByRole('row').filter({ hasText: `#${n}` })
  check('backlog : l’Epic a son panneau, pas de ligne dans les blocs', (await page.locator('#liste-epics').getByText('ZZ k Epic').count()) >= 1 && (await table.getByRole('link', { name: 'ZZ k Epic' }).count()) === 0)
  check('backlog : sous-tâches masquées, comptées « 1/2 » sur le parent', (await table.getByRole('link', { name: 'ZZ k Sous 2' }).count()) === 0 && (await row(story.n).innerText()).includes('1/2'), await row(story.n).innerText())
  check('backlog : colonne Points', (await table.getByRole('columnheader', { name: 'Points' }).count()) === 1 && /8/.test(await row(story.n).innerText()))
  const cells = await table.evaluate((t) => [...t.querySelectorAll('[role=cell]')].filter((c) => c.scrollWidth > c.clientWidth + 2).map((c) => `${c.innerText.replace(/\s+/g, ' ').slice(0, 30)} ${c.scrollWidth}/${c.clientWidth}`))
  check('backlog 1440 px : aucun contenu ne déborde de sa colonne', cells.length === 0, cells.join(' | '))
  check('backlog 1440 px : pas de débordement', await noOverflow(page))
  bad = await axeBad(page); check('axe sur le backlog : 0 violation critique ou sérieuse', bad.length === 0, bad.map((v) => v.id + ':' + v.nodes.map((n) => n.target.join(' ')).slice(0, 2).join(';')).join(' | '))
  if (out) await page.screenshot({ path: out + 'lotK-backlog.png' })
  await page.getByRole('button', { name: new RegExp(`Voir ses tickets.*${epic.n}`) }).click(); await wait(page, 600)
  check('« Voir ses tickets » filtre le backlog et l’écrit dans l’adresse', page.url().includes(`epic=${epic.id}`) && (await table.getByRole('link', { name: /^ZZ k/ }).count()) === 1, page.url())
  await page.getByRole('tab', { name: 'Sprint actif' }).click(); await wait(page, 800)
  const main = page.locator('main')
  check('sprint : la Story porte son Epic ; ni Epic ni sous-tâche en carte', (await main.getByText('ZZ k Story').count()) >= 1 && (await main.getByText('ZZ k Sous 2').count()) === 0)
  const sticksOut = await page.evaluate(() => [...document.querySelectorAll('[role=group][aria-label^="Ticket "]')].filter((c) => [...c.querySelectorAll('button')].some((b) => b.getBoundingClientRect().right > c.getBoundingClientRect().right + 1)).length)
  check('sprint : aucun bouton ne dépasse de sa carte', sticksOut === 0, `${sticksOut} carte(s)`)
  if (out) await page.screenshot({ path: out + 'lotK-kanban.png' })
  // 7. Liste des tickets : filtre par type
  await page.goto(base + `/tickets?type=sous_tache&projet=${pid}`); await page.getByRole('table').waitFor({ timeout: 20000 }); await wait(page, 700)
  check('liste Tickets : le filtre « Sous-tâche » ne montre que les sous-tâches', (await page.getByRole('link', { name: /ZZ k Sous/ }).count()) >= 2 && (await page.getByRole('link', { name: /ZZ k Story/ }).count()) === 0)

  // 8. Corbeille : les sous-tâches suivent leur parent, et reviennent avec lui
  await open(story.n)
  await page.getByRole('button', { name: 'Autres actions du ticket' }).click(); await page.getByRole('menuitem', { name: /Supprimer/ }).click()
  const del = page.getByRole('dialog'); await del.waitFor()
  check('la confirmation annonce le sort des 2 sous-tâches', /2 sous-tâches iront aussi/.test(await del.innerText()), await del.innerText())
  await del.getByRole('textbox').fill(String(story.n)); await del.getByRole('button', { name: /corbeille|Supprimer/i }).last().click(); await wait(page, 2000)
  check('parent et sous-tâches à la corbeille (base)', !!(await get('ZZ k Story')).deleted_at && !!(await get('ZZ k Sous 2')).deleted_at && !(await get('ZZ k Autre')).deleted_at)
  await page.goto(base + '/tickets/corbeille'); await page.getByText('ZZ k Story').first().waitFor({ timeout: 20000 })
  await page.getByRole('button', { name: new RegExp(`Restaurer.*${story.n}`) }).click(); await wait(page, 2000)
  check('restaurer ramène aussi les sous-tâches, et la page se met à jour', !(await get('ZZ k Sous 1')).deleted_at && !(await get('ZZ k Sous 2')).deleted_at && (await page.getByText('ZZ k Sous 2').count()) === 0)
  check('aucune erreur JavaScript', errors.length === 0, errors.join('|'))
  await ctx.close()

  // 9. Tablette et mobile
  for (const [label, size] of [['tablette', { width: 768, height: 900 }], ['mobile', { width: 375, height: 800 }]]) {
    const s = await login(browser, base, 'demo.karim@kwark.education', size)
    for (const [what, path] of [['fiche', `/tickets/${story.n}`], ['backlog', `/projets/${pid}?vue=backlog`]]) {
      await s.page.goto(base + path); await s.page.getByText('ZZ k Story').first().waitFor({ timeout: 20000 }); await wait(s.page)
      check(`${label} : ${what} sans débordement`, await noOverflow(s.page))
      if (out) await s.page.screenshot({ path: out + `lotK-${what}-${label}.png`, fullPage: true })
    }
    await s.ctx.close()
  }
  // 10. Collaborateur : type en lecture seule, rien des points, des sous-tâches ni des liens
  await sql(`update public.tickets set requester_id='${hugo.id}' where id='${story.id}'`)
  const h = await login(browser, base, 'demo.hugo@kwark.education')
  await h.page.goto(base + `/mes-demandes/${story.n}`); await h.page.getByRole('heading', { level: 1 }).waitFor({ timeout: 20000 }); await wait(h.page)
  const text = await h.page.locator('main').innerText()
  check('collaborateur : type visible en lecture seule', /Story/.test(text) && (await h.page.getByRole('group', { name: 'Type' }).count()) === 0)
  check('collaborateur : ni story points, ni sous-tickets, ni liens, ni Epic', !/Story points|Sous-tickets|Tickets liés|ZZ k Epic|ZZ k Sous|Bloque/.test(text), text.slice(0, 400))
  await h.ctx.close()
} catch (e) { console.log('ERREUR', e.message); check('exécution du test', false, e.message) }
finally {
  await closeSprint(sprint)
  if (pid) await sql(`delete from public.tickets where project_id='${pid}' and title like 'ZZ k %'`).catch((e) => console.log('NETTOYAGE', e.message))
}
await browser.close(); server.kill()
process.exit(done() ? 0 : 1)
