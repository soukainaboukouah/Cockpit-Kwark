// Lot C — fiche ticket : barre d'actions, onglets, champs sur place, temps passé sur prévu, historique.
import { chromium, startVite, login, reporter, axeBad, noOverflow, sql, ROOT, pickDate } from './lib.mjs'
const { base, server } = await startVite(ROOT, 5199)
const { check, done } = reporter()
const browser = await chromium.launch()
const out = process.env.UX_CAPTURES ?? ''
let tid = null
try {
  const [p] = await sql(`select p.id from public.projects p join public.profiles u on u.id = p.created_by where u.email like 'demo.%@kwark.education' and p.name = 'GoodGrades' limit 1`)
  const [hugo] = await sql(`select id from public.profiles where email = 'demo.hugo@kwark.education'`)
  const [t] = await sql(`insert into public.tickets (project_id, title, description, status, priority, source, requester_id, requester_name, requester_email) values ('${p.id}', 'ZZ test fiche', 'Ticket jetable du test UX', 'a_faire', 'basse', 'helpdesk', '${hugo.id}', 'Hugo Demo', 'demo.hugo@kwark.education') returning id, ticket_number`)
  tid = t.id; const num = String(t.ticket_number)
  const db = async () => (await sql(`select issue_type, due_date::text, estimate_minutes, assignee_id from public.tickets where id='${tid}'`))[0]
  const { ctx, page, errors } = await login(browser, base, 'demo.karim@kwark.education')
  const open = async () => { await page.goto(base + `/tickets/${num}`); await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 20000 }); await page.getByRole('tablist', { name: 'Activité du ticket' }).waitFor(); await page.waitForTimeout(700) }
  await open()
  // 1. Barre d'actions
  const bar = page.getByRole('group', { name: 'Actions du ticket' })
  const names = (await bar.getByRole('button').allInnerTexts()).map((x) => x.trim().replace(/\s+/g, ' '))
  check('barre d’actions : M’assigner, Répondre au demandeur, Saisir du temps, Modifier, puis « ⋯ »', ['M’assigner', 'Répondre au demandeur', 'Saisir du temps', 'Modifier'].every((n, i) => names[i] === n) && (await bar.getByRole('button', { name: 'Autres actions du ticket' }).count()) === 1, JSON.stringify(names))
  const tabs = (await page.getByRole('tab').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim())
  check('4 onglets : Tout, Commentaires, Historique, Temps', ['Tout', 'Commentaires', 'Historique', 'Temps'].every((n, i) => tabs[i]?.startsWith(n)) && tabs.length === 4, JSON.stringify(tabs))
  // 2. Menu « ⋯ » : Supprimer en dernier
  await bar.getByRole('button', { name: 'Autres actions du ticket' }).click()
  const items = (await page.getByRole('menuitem').allInnerTexts()).map((x) => x.trim())
  check('menu « ⋯ » : « Copier le lien » puis « Supprimer… » en dernier', items[0] === 'Copier le lien' && /^Supprimer/.test(items.at(-1) ?? ''), JSON.stringify(items))
  await page.keyboard.press('Escape')
  // 3. M'assigner
  await bar.getByRole('button', { name: 'M’assigner' }).click(); await page.waitForTimeout(1200)
  check('« M’assigner » : le ticket m’est assigné (base) et le bouton disparaît', !!(await db()).assignee_id && (await bar.getByRole('button', { name: 'M’assigner' }).count()) === 0)
  // 4. Champs sur place
  await page.getByRole('group', { name: 'Type', exact: true }).getByRole('button', { name: 'Bug', exact: true }).click(); await page.waitForTimeout(1000)
  await pickDate(page, 'Échéance', '2030-05-17'); await page.waitForTimeout(1000)
  const est = page.getByLabel('Temps prévu (heures)')
  await est.fill('7h20'); await est.blur(); await page.waitForTimeout(500)
  check('estimation invalide : message sous le champ, rien d’enregistré', (await page.getByText(/multiple de 15 minutes/).count()) >= 1 && (await db()).estimate_minutes === null)
  await est.fill('8'); await est.blur(); await page.waitForTimeout(1200)
  const row = await db()
  check('type, échéance et estimation modifiés sur place : enregistrés en base', row.issue_type === 'bug' && row.due_date === '2030-05-17' && row.estimate_minutes === 480, JSON.stringify(row))
  // 5. Saisir du temps (popover)
  const logBtn = bar.getByRole('button', { name: 'Saisir du temps' })
  await logBtn.click(); const dlg = page.getByRole('dialog', { name: 'Saisir du temps sur ce ticket' }); await dlg.waitFor()
  check('popover « Saisir du temps » : le focus entre dans le panneau', await dlg.evaluate((el) => el.contains(document.activeElement)))
  await page.keyboard.press('Escape'); await page.waitForTimeout(200)
  check('Échap ferme le popover et le focus revient sur le bouton', (await dlg.count()) === 0 && (await logBtn.evaluate((el) => el === document.activeElement)))
  await logBtn.click(); await dlg.getByLabel('Durée').fill('abc'); await dlg.getByRole('button', { name: 'Enregistrer' }).click()
  check('durée invalide : message clair dans le panneau', (await dlg.getByText(/Format non reconnu/).count()) === 1)
  await dlg.getByLabel('Durée').fill('2'); await dlg.getByLabel('Commentaire (facultatif)').fill('Premier jet'); await dlg.getByRole('button', { name: 'Enregistrer' }).click()
  await page.getByText(/saisies sur le ticket n°/).first().waitFor({ timeout: 8000 }); await page.waitForTimeout(800)
  const mins = Number((await sql(`select coalesce(sum(duration_minutes),0) m from public.time_entries where ticket_id='${tid}'`))[0].m)
  check('2 h saisies : enregistrées en base', mins === 120, String(mins))
  const bar1 = page.getByRole('progressbar', { name: 'Temps passé sur temps prévu' })
  check('barre « temps passé sur prévu » : 2 h sur 8 h (25 %)', (await bar1.getAttribute('aria-valuetext')) === '2 h sur 8 h prévues, 25 %', await bar1.getAttribute('aria-valuetext'))
  await logBtn.click(); await dlg.getByLabel('Durée').fill('7'); await dlg.getByRole('button', { name: 'Enregistrer' }).click(); await page.waitForTimeout(1500)
  check('heures du même jour : la durée s’ajoute (une seule ligne) et la barre signale le dépassement', Number((await sql(`select count(*) n from public.time_entries where ticket_id='${tid}'`))[0].n) === 1 && (await page.getByText('Dépassé de 1 h').count()) === 1)
  // 6. Onglets
  await page.getByRole('tab', { name: /^Historique/ }).click()
  const hist = await page.getByRole('list', { name: /Historique des changements/ }).innerText()
  check('onglet Historique : assignation, type, échéance, temps prévu avec le nom de la personne', /Assigné à/.test(hist) && /Type : Tâche → Bug/.test(hist) && /Échéance : aucune → 17 mai 2030/.test(hist) && /Temps prévu : aucune → 8 h/.test(hist) && /Karim/.test(hist), hist.slice(0, 300))
  await page.getByRole('tab', { name: /^Temps/ }).click()
  const tt = await page.getByRole('tabpanel').innerText()
  check('onglet Temps : total 9 h et ma ligne d’heures', /Total sur ce ticket : 9 h/.test(tt) && /Vous/.test(tt) && /Premier jet/.test(tt), tt.slice(0, 200))
  await page.getByRole('tab', { name: /^Tout/ }).click(); await page.waitForTimeout(300)
  const all = await page.getByRole('tabpanel').innerText()
  check('onglet Tout : changements et heures mêlés dans le fil', /Type : Tâche → Bug/.test(all) && /saisies le/.test(all))
  await page.getByRole('tab', { name: /^Tout/ }).focus(); await page.keyboard.press('ArrowRight')
  check('flèche droite : passe à l’onglet suivant (Commentaires)', (await page.getByRole('tab', { name: /^Commentaires/ }).getAttribute('aria-selected')) === 'true')
  // 7. Répondre au demandeur
  await bar.getByRole('button', { name: 'Répondre au demandeur' }).click(); await page.waitForTimeout(300)
  const reply = page.getByRole('textbox', { name: 'Réponse au demandeur', exact: true })
  check('« Répondre au demandeur » : champ en mode réponse, curseur dedans', (await reply.count()) === 1 && (await reply.evaluate((el) => el === document.activeElement)), `champs:${await reply.count()} actif:${await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName)}`)
  // 8. Accessibilité et tailles
  for (const id of ['Tout', 'Historique', 'Temps']) {
    await page.getByRole('tab', { name: new RegExp('^' + id) }).click(); await page.waitForTimeout(300)
    const bad = await axeBad(page); check(`axe sur l’onglet ${id} : 0 violation critique/sérieuse`, bad.length === 0, bad.map((v) => v.id + ':' + v.nodes.length).join(','))
  }
  if (out) { await page.getByRole('tab', { name: /^Tout/ }).click(); await page.screenshot({ path: out + 'lotC-1440.png', fullPage: true }) }
  check('aucune erreur JavaScript', errors.length === 0, errors.join('|'))
  await ctx.close()
  for (const [label, size] of [['tablette', { width: 768, height: 900 }], ['mobile', { width: 375, height: 800 }]]) {
    const s = await login(browser, base, 'demo.karim@kwark.education', size)
    await s.page.goto(base + `/tickets/${num}`); await s.page.getByRole('tablist', { name: 'Activité du ticket' }).waitFor({ timeout: 20000 }); await s.page.waitForTimeout(600)
    check(`${label} : fiche sans débordement horizontal de la page`, await noOverflow(s.page))
    if (out) await s.page.screenshot({ path: out + `lotC-${label}.png` }); await s.ctx.close()
  }
  // 9. Autres rôles
  const h = await login(browser, base, 'demo.hugo@kwark.education')
  await h.page.goto(base + `/mes-demandes/${num}`); await h.page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 20000 }); await h.page.waitForTimeout(800)
  const hbody = await h.page.locator('main').innerText()
  check('collaborateur demandeur : ni onglets, ni historique, ni temps prévu ni barre d’actions', (await h.page.getByRole('tablist').count()) === 0 && !/Historique|Temps prévu|Temps passé|Saisir du temps/.test(hbody), hbody.slice(0, 200))
  check('collaborateur demandeur : voit le type et l’échéance en lecture seule', /Bug/.test(hbody) && /17 mai 2030/.test(hbody) && (await h.page.getByLabel('Échéance').count()) === 0)
  const hbad = await axeBad(h.page); check('axe (collaborateur) : 0 violation critique/sérieuse', hbad.length === 0, hbad.map((v) => v.id).join(','))
  await h.ctx.close()
  const l = await login(browser, base, 'demo.lea@kwark.education')
  await l.page.goto(base + `/tickets/${num}`); await l.page.waitForTimeout(2500)
  check('membre d’un autre projet : « Ticket introuvable »', (await l.page.getByText('Ticket introuvable').count()) === 1)
  await l.ctx.close()
} catch (e) { console.log('ERREUR', e.message); check('exécution du test', false, e.message) }
finally {
  if (tid) {
    await sql(`delete from public.time_entries where ticket_id='${tid}'`).catch(() => {})
    await sql(`delete from public.tickets where id='${tid}'`).catch(() => {})
  }
}
await browser.close(); server.kill()
process.exit(done() ? 0 : 1)
