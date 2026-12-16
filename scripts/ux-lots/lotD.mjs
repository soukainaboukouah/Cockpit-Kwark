// Lot D — feuille de temps : panneau « Ajouter une ligne », types d'activité, client / lieu / facturable, 3 cartes de synthèse.
import { chromium, startVite, login, reporter, axeBad, noOverflow, sql, ROOT } from './lib.mjs'
const { base, server } = await startVite(ROOT, 5199)
const { check, done } = reporter()
const browser = await chromium.launch()
const out = process.env.UX_CAPTURES ?? ''
let tid = null
const startedAt = new Date(Date.now() - 60000).toISOString()
let karimId = null
try {
  const [p] = await sql(`select p.id from public.projects p join public.profiles u on u.id = p.created_by where u.email like 'demo.%@kwark.education' and p.name = 'GoodGrades' limit 1`)
  const [karim] = await sql(`select id from public.profiles where email = 'demo.karim@kwark.education'`)
  karimId = karim.id
  const [t] = await sql(`insert into public.tickets (project_id, title, description, status, priority, source, requester_name, requester_email) values ('${p.id}', 'ZZ test heures', 'Ticket jetable du test UX', 'a_faire', 'basse', 'interne', 'Test', 'test@kwark.education') returning id, ticket_number`)
  tid = t.id; const num = String(t.ticket_number)
  const rows = async () => sql(`select activity_type, activity_label, client, location, billable, duration_minutes, project_id, ticket_id from public.time_entries where user_id='${karimId}' and created_at >= '${startedAt}' order by created_at`)
  const { ctx, page, errors } = await login(browser, base, 'demo.karim@kwark.education')
  await page.goto(base + '/feuille-de-temps'); await page.getByRole('heading', { level: 1, name: 'Ma feuille de temps' }).waitFor({ timeout: 20000 })
  await page.getByRole('region', { name: 'Synthèse de la semaine' }).waitFor({ timeout: 20000 }).catch(() => {})
  const addBtn = page.getByRole('button', { name: 'Ajouter une ligne' }).first()
  const dlg = page.getByRole('dialog', { name: 'Ajouter une ligne' })
  // 1. Ouverture : focus, types
  await addBtn.click(); await dlg.waitFor()
  check('panneau : le focus entre dans le panneau', await dlg.evaluate((el) => el.contains(document.activeElement)))
  check('panneau : 11 types d’activité proposés', (await dlg.getByRole('radio', { name: /.+/ }).count()) >= 11)
  check('panneau : sous-titre « Semaine N · dates »', (await dlg.innerText()).match(/Semaine \d+ ·/) !== null)
  // 2. Validation ticket vide
  await dlg.getByRole('button', { name: 'Ajouter la ligne' }).click()
  check('ticket non choisi : message clair sous le champ', (await dlg.getByText(/Choisissez un ticket dans la liste/).count()) === 1)
  // 3. Ligne ticket avec 2 h le lundi
  await dlg.getByLabel('Ticket', { exact: true }).fill(num); await dlg.getByRole('list', { name: 'Tickets trouvés' }).waitFor({ timeout: 8000 })
  await dlg.getByRole('list', { name: 'Tickets trouvés' }).getByRole('button').first().click()
  check('ticket choisi : le projet est déduit (nom affiché)', (await dlg.getByText('GoodGrades').count()) >= 1)
  const hoursGroup = dlg.getByRole('group', { name: 'Heures de la semaine' })
  await hoursGroup.getByRole('textbox').nth(0).fill('abc'); await dlg.getByRole('button', { name: 'Ajouter la ligne' }).click()
  check('heures invalides : message clair dans le panneau', (await dlg.getByRole('alert').count()) >= 1)
  await hoursGroup.getByRole('textbox').nth(0).fill('2'); await dlg.getByRole('button', { name: 'Ajouter la ligne' }).click(); await dlg.waitFor({ state: 'detached' }); await page.waitForTimeout(1500)
  let db = await rows()
  check('ligne ticket : type « ticket », 2 h, facturable (projet connu), enregistrée en base', db.length === 1 && db[0].activity_type === 'ticket' && db[0].duration_minutes === 120 && db[0].billable === true && db[0].ticket_id === tid, JSON.stringify(db))
  check('focus revenu sur « Ajouter une ligne » après fermeture', await addBtn.evaluate((el) => el === document.activeElement))
  // 4. Réunion hors projet : libellé obligatoire, client, 1 h 30 le mardi
  await addBtn.click(); await dlg.waitFor()
  await dlg.getByRole('radio', { name: /^Réunion/ }).check({ force: true })
  check('réunion : pas de champ « Lieu »', (await dlg.getByLabel('Lieu').count()) === 0)
  await dlg.getByRole('button', { name: 'Ajouter la ligne' }).click()
  check('hors projet sans libellé : message clair', (await dlg.getByText(/Indiquez un libellé/).count()) === 1)
  await dlg.getByLabel('Libellé').fill('ZZ Réunion équipe'); await dlg.getByLabel(/^Client/).fill('ZZ Client')
  check('facturable : « Non » par défaut hors projet', await dlg.getByRole('radio', { name: 'Non' }).isChecked())
  await hoursGroup.getByRole('textbox').nth(1).fill('1h30'); await dlg.getByRole('button', { name: 'Ajouter la ligne' }).click(); await dlg.waitFor({ state: 'detached' }); await page.waitForTimeout(1500)
  db = await rows()
  const reu = db.find((r) => r.activity_label === 'ZZ Réunion équipe')
  check('réunion : type, client, 90 min, non facturable, enregistrés en base', !!reu && reu.activity_type === 'reunion' && reu.client === 'ZZ Client' && reu.duration_minutes === 90 && reu.billable === false && reu.project_id === null, JSON.stringify(reu))
  // 5. Salon avec lieu, sans heures ; doublon refusé
  await addBtn.click(); await dlg.waitFor()
  await dlg.getByRole('radio', { name: /^Salon/ }).check({ force: true })
  check('salon : le champ « Lieu » apparaît', (await dlg.getByLabel('Lieu').count()) === 1)
  await dlg.getByLabel('Libellé').fill('ZZ Salon'); await dlg.getByLabel('Lieu').fill('Lyon'); await dlg.getByRole('button', { name: 'Ajouter la ligne' }).click(); await dlg.waitFor({ state: 'detached' })
  const grid = page.getByRole('table')
  check('ligne ajoutée sans heures : visible dans la grille avec badge, lieu et « Non facturable »', /Salon \/ événement/.test(await grid.innerText()) && /Lyon/.test(await grid.innerText()) && /Non facturable/.test(await grid.innerText()))
  await addBtn.click(); await dlg.waitFor()
  await dlg.getByRole('radio', { name: /^Réunion/ }).check({ force: true }); await dlg.getByLabel('Libellé').fill('zz réunion équipe'); await dlg.getByRole('button', { name: 'Ajouter la ligne' }).click()
  check('ligne en double : refusée avec un message clair', (await dlg.getByText(/existe déjà/).count()) === 1)
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  check('Échap ferme le panneau', (await dlg.count()) === 0 && (await addBtn.evaluate((el) => el === document.activeElement)))
  // 6. Cartes de synthèse
  const mins = (t) => { const m = /(\d+)\s*h(?:\s*(\d+))?/.exec(t ?? ''); return m ? Number(m[1]) * 60 + Number(m[2] ?? 0) : NaN }
  const [wk] = await sql(`select coalesce(sum(duration_minutes),0)::int total, coalesce(sum(duration_minutes) filter (where billable),0)::int bill from public.time_entries where user_id='${karimId}' and work_date >= date_trunc('week', current_date)::date and work_date < date_trunc('week', current_date)::date + 7`)
  const prog = page.getByRole('progressbar', { name: /Heures saisies sur l’objectif/ })
  const txt = (await prog.getAttribute('aria-valuetext')) ?? ''
  check('carte 1 : total de la semaine (égal à la base) sur 35 h', /sur 35 h/.test(txt) && mins(txt.split(' sur ')[0]) === wk.total, `${txt} / base ${wk.total}`)
  const reuBtn = page.getByRole('button', { name: /^Réunions/ })
  check('carte 2 : répartition Projets / Réunions / Autres', (await page.getByRole('button', { name: /^Projets/ }).count()) === 1 && (await reuBtn.count()) === 1 && (await page.getByRole('button', { name: /^Autres/ }).count()) === 1)
  await reuBtn.click(); await page.waitForTimeout(300)
  const filtered = await grid.innerText()
  check('clic sur « Réunions » : la grille ne montre que les réunions (aria-pressed)', /ZZ Réunion équipe/.test(filtered) && !/ZZ Salon/.test(filtered) && (await reuBtn.getAttribute('aria-pressed')) === 'true')
  await reuBtn.click(); await page.waitForTimeout(300)
  check('second clic : filtre retiré', /ZZ Salon/.test(await grid.innerText()))
  const bill = page.getByRole('progressbar', { name: 'Part des heures facturables' })
  const bt = (await bill.getAttribute('aria-valuetext')) ?? ''
  const [bf, nb] = bt.split(',')
  check('carte 3 : heures facturables et non facturables égales à la base', mins(bf) === wk.bill && mins(nb) === wk.total - wk.bill, `${bt} / base ${wk.bill} facturables, ${wk.total - wk.bill} non`)
  // 7. Saisie dans la grille : la ligne garde son type
  const cell = page.getByLabel(/Heures, .*ZZ Salon.*mercredi/i).first()
  await cell.fill('1'); await cell.blur(); await page.waitForTimeout(1500)
  db = await rows()
  const sal = db.find((r) => r.activity_label === 'ZZ Salon')
  check('heures saisies dans la grille sur une ligne ajoutée : type, lieu conservés en base', !!sal && sal.activity_type === 'salon' && sal.location === 'Lyon' && sal.duration_minutes === 60, JSON.stringify(sal))
  // 8. Accessibilité et tailles
  let bad = await axeBad(page); check('axe sur la page : 0 violation critique/sérieuse', bad.length === 0, bad.map((v) => v.id + ':' + v.nodes.length).join(','))
  await addBtn.click(); await dlg.waitFor()
  bad = await axeBad(page); check('axe avec le panneau ouvert : 0 violation critique/sérieuse', bad.length === 0, bad.map((v) => v.id + ':' + v.nodes.length).join(','))
  if (out) await page.screenshot({ path: out + 'lotD-panneau-1440.png' })
  await page.keyboard.press('Escape')
  if (out) await page.screenshot({ path: out + 'lotD-1440.png', fullPage: true })
  check('aucune erreur JavaScript', errors.length === 0, errors.join('|'))
  await ctx.close()
  for (const [label, size] of [['tablette', { width: 768, height: 900 }], ['mobile', { width: 375, height: 800 }]]) {
    const s = await login(browser, base, 'demo.karim@kwark.education', size)
    await s.page.goto(base + '/feuille-de-temps'); await s.page.getByRole('heading', { level: 1, name: 'Ma feuille de temps' }).waitFor({ timeout: 20000 }); await s.page.waitForTimeout(1000)
    check(`${label} : page sans débordement horizontal`, await noOverflow(s.page))
    await s.page.getByRole('button', { name: 'Ajouter une ligne' }).first().click(); const d = s.page.getByRole('dialog', { name: 'Ajouter une ligne' }); await d.waitFor(); await s.page.waitForTimeout(300)
    check(`${label} : panneau sans débordement et bouton « Ajouter la ligne » visible`, await noOverflow(s.page) && (await d.getByRole('button', { name: 'Ajouter la ligne' }).isVisible()))
    if (out) await s.page.screenshot({ path: out + `lotD-panneau-${label}.png` })
    await s.ctx.close()
  }
  // 9. Collaborateur : la même page fonctionne
  const h = await login(browser, base, 'demo.hugo@kwark.education')
  await h.page.goto(base + '/feuille-de-temps'); await h.page.getByRole('heading', { level: 1, name: 'Ma feuille de temps' }).waitFor({ timeout: 20000 })
  await h.page.getByRole('button', { name: 'Ajouter une ligne' }).first().click(); const hd = h.page.getByRole('dialog', { name: 'Ajouter une ligne' }); await hd.waitFor()
  check('collaborateur : peut ouvrir le panneau et choisir un type', (await hd.getByRole('radio', { name: /^Formation/ }).count()) === 1)
  await h.ctx.close()
} catch (e) { console.log('ERREUR', e.message); check('exécution du test', false, e.message) }
finally {
  if (karimId) await sql(`delete from public.time_entries where user_id='${karimId}' and created_at >= '${startedAt}'`).catch(() => {})
  if (tid) {
    await sql(`delete from public.time_entries where ticket_id='${tid}'`).catch(() => {})
    await sql(`delete from public.tickets where id='${tid}'`).catch(() => {})
  }
}
await browser.close(); server.kill()
process.exit(done() ? 0 : 1)
