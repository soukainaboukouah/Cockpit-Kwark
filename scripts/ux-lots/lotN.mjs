// V2, lot 4 — feuilles de temps : soumettre, valider, renvoyer, rouvrir, verrou, menu replié.
import { chromium, startVite, login, reporter, axeBad, noOverflow, sql, ROOT } from './lib.mjs'
const { base, server } = await startVite(ROOT, 5210)
const { check, done } = reporter()
const browser = await chromium.launch()
const out = process.env.UX_CAPTURES ?? ''
const MON = '2025-03-10' // une semaine passée sans aucune saisie
const FRI = '2025-03-14'
const sessions = []
const wait = (page, ms = 1200) => page.waitForTimeout(ms)
let ids = []
let lea = null
try {
  const people = await sql(`select id, email, role from public.profiles where email in ('demo.karim@kwark.education','demo.lea@kwark.education','demo.hugo@kwark.education')`)
  ids = people.map((p) => p.id)
  const [karim, l, hugo] = ['karim', 'lea', 'hugo'].map((n) => people.find((p) => p.email.startsWith(`demo.${n}`)))
  lea = l
  await sql(`update public.profiles set role = 'super_admin' where id = '${lea.id}'`) // le temps du test
  const day = (i) => `2025-03-${10 + i}`
  const row = (u, label, i, min) => `('${u}', '${label}', 'reunion', '${day(i)}', ${min})`
  await sql(`insert into public.time_entries (user_id, activity_label, activity_type, work_date, duration_minutes) values ${[
    ...[0, 1, 2, 3].map((i) => row(karim.id, 'ZZ n Réunions', i, 420)), row(karim.id, 'ZZ n Réunions', 4, 270),
    row(hugo.id, 'ZZ n Support', 0, 420), row(lea.id, 'ZZ n Pilotage', 0, 420)].join(',')}`)
  const state = async (u) => (await sql(`select status, comment, review_comment from public.timesheet_weeks where user_id='${u}' and week_start='${MON}'`))[0]

  const k = await login(browser, base, 'demo.karim@kwark.education'); sessions.push(k)
  const { page } = k
  const shot = async (p, name) => { if (out) await p.screenshot({ path: `${out}lotN-${name}.png`, fullPage: true }) }
  const url = `${base}/feuille-de-temps?vue=semaine&date=${MON}`
  await page.goto(url); await page.getByRole('list', { name: 'État de la semaine' }).waitFor({ timeout: 25000 }); await wait(page)

  // 1. Brouillon : bandeau, grille, menu
  check('bandeau : Brouillon est l’étape en cours', /Brouillon/.test(await page.locator('[aria-current="step"]').innerText()))
  check('total « 32,5 h sur 35 h attendues »', /32,5 h sur 35 h attendues/.test((await page.locator('main').innerText()).replace(/\s+/g, ' ')))
  check('vendredi incomplet : phrase et case signalées en toutes lettres', (await page.getByText(/Vendredi incomplet :/).count()) === 1 && /4,5 h\s*incomplet/.test(await page.locator('tfoot').innerText()))
  check('samedi et dimanche dans une seule colonne', (await page.locator('thead th').count()) === 8)
  await page.getByRole('button', { name: /^Sam · Dim/ }).click()
  check('un clic affiche les deux jours', (await page.locator('thead th').count()) === 9)
  const menu = page.locator('aside').first()
  check('menu replié automatiquement', (await menu.boundingBox()).width < 90 && (await menu.getByRole('link', { name: 'Projets' }).count()) === 1)
  await menu.getByRole('button', { name: 'Déplier le menu' }).click()
  check('un bouton le déplie', (await menu.boundingBox()).width > 200)
  await menu.getByRole('button', { name: 'Replier le menu' }).click()
  await menu.getByRole('link', { name: 'Projets' }).click(); await wait(page)
  check('ailleurs, le menu reste déplié', (await menu.boundingBox()).width > 200)
  await page.goto(url); await page.getByRole('button', { name: 'Soumettre ma semaine' }).waitFor(); await wait(page)
  check('accessibilité et mise en page : brouillon', (await axeBad(page)).length === 0 && await noOverflow(page), (await axeBad(page)).join(' | '))
  await shot(page, 'brouillon')

  // 2. Soumettre
  await page.getByRole('button', { name: 'Soumettre ma semaine' }).click()
  const dlg = page.getByRole('dialog', { name: /^Soumettre la semaine/ }); await dlg.waitFor()
  check('la fenêtre rappelle le jour incomplet', /Vendredi incomplet/.test(await dlg.innerText()))
  await dlg.getByLabel(/^Commentaire/).fill('ZZ parti plus tôt vendredi')
  await shot(page, 'soumettre')
  await dlg.getByRole('button', { name: 'Soumettre', exact: true }).click(); await dlg.waitFor({ state: 'detached' }); await wait(page)
  const s1 = await state(karim.id)
  check('soumise en base, avec le commentaire', s1?.status === 'soumise' && s1.comment === 'ZZ parti plus tôt vendredi', JSON.stringify(s1))
  check('grille verrouillée : plus aucun champ ni ajout', (await page.locator('tbody input').count()) === 0 && (await page.getByRole('button', { name: /Ajouter une ligne/ }).count()) === 0 && (await page.getByText(/En attente de validation/).count()) === 1)
  await page.goto(`${base}/feuille-de-temps?vue=jour&date=${FRI}`); await page.getByText('Heures du jour').waitFor(); await wait(page)
  check('vue Jour : lecture seule et expliquée', (await page.getByText(/est soumise : elle est verrouillée/).count()) === 1 && (await page.getByRole('button', { name: /^(Ajouter une activité|Modifier la saisie|Supprimer la saisie)/ }).count()) === 0)
  await page.goto(`${base}/feuille-de-temps?vue=mois&date=${MON}`); await page.getByText('Total du mois').waitFor(); await wait(page)
  check('vue Mois : la semaine 11 est marquée « Soumise »', /Soumise/.test(await page.getByRole('row').filter({ hasText: 'S11' }).locator('th').innerText()))
  await page.goto(url); await page.getByText(/En attente de validation/).waitFor()

  // 3. Collaborateur : soumet aussi, a une cloche, n'entre pas dans la validation
  const h = await login(browser, base, 'demo.hugo@kwark.education'); sessions.push(h)
  await h.page.goto(url); await h.page.getByRole('button', { name: 'Soumettre ma semaine' }).click()
  await h.page.getByRole('dialog').getByRole('button', { name: 'Soumettre', exact: true }).click(); await wait(h.page, 2000)
  check('un collaborateur soumet sa semaine', (await state(hugo.id))?.status === 'soumise')
  check('il a la cloche, pour être prévenu de la réponse', (await h.page.getByRole('button', { name: /Notifications/ }).count()) === 1)
  for (const [who, p] of [['collaborateur', h.page], ['membre', page]]) {
    const back = p.url()
    await p.goto(base + '/feuilles-equipe'); await wait(p, 2000)
    check(`${who} : pas d’accès à la validation`, !p.url().includes('/feuilles-equipe') && (await p.getByRole('link', { name: /Validation des feuilles/ }).count()) === 0)
    await p.goto(back); await wait(p)
  }

  // 4. Super admin
  await sql(`insert into public.timesheet_weeks (user_id, week_start, status, submitted_at) values ('${lea.id}', '${MON}', 'soumise', now())`)
  const a = await login(browser, base, 'demo.lea@kwark.education'); sessions.push(a)
  const ap = a.page
  await ap.goto(base + '/feuilles-equipe'); await ap.getByRole('heading', { level: 1, name: 'Validation des feuilles de temps' }).waitFor({ timeout: 25000 }); await wait(ap, 2000)
  check('menu : nombre de semaines à valider', /\d+\s*à valider/.test(await ap.getByRole('link', { name: /Validation des feuilles/ }).first().innerText()))
  await ap.getByRole('button', { name: /semaine du 10 mars 2025/ }).click(); await wait(ap, 2000)
  check('les autres semaines en attente sont à un clic', ap.url().includes(`semaine=${MON}`))
  const line = (p) => ap.locator(`tr[data-person="${{ Karim: karim.id, Hugo: hugo.id, Léa: lea.id }[p]}"]`)
  check('3 semaines à valider dans les cartes', /À valider\s*3/.test(await ap.locator('main dl').innerText()), await ap.locator('main dl').innerText())
  check('heures, répartition, statut et commentaire', /32,5 h/.test(await line('Karim').innerText()) && /Réunion 32,5 h/.test(await line('Karim').innerText()) && /Soumise/.test(await line('Karim').innerText()) && /parti plus tôt/.test(await line('Karim').innerText()), await line('Karim').innerText())
  check('sa propre semaine : pas de bouton Valider', (await line('Léa').getByRole('button', { name: /^Valider/ }).count()) === 0 && /autre super admin/.test(await line('Léa').innerText()))
  await line('Karim').getByRole('button', { name: /^À corriger/ }).click()
  const motif = ap.getByLabel(/^Motif du renvoi pour/)
  check('« À corriger » ouvre le motif, champ actif', await motif.evaluate((el) => el === document.activeElement))
  await ap.getByRole('button', { name: /^Renvoyer à/ }).click()
  check('motif obligatoire', (await ap.getByText('Indiquez ce qui est à corriger.').count()) === 1)
  await motif.fill('ZZ Mercredi : précisez le projet')
  check('accessibilité et mise en page : validation', (await axeBad(ap)).length === 0 && await noOverflow(ap), (await axeBad(ap)).join(' | '))
  await shot(ap, 'validation')
  await ap.getByRole('button', { name: /^Renvoyer à/ }).click(); await wait(ap, 2500)
  check('renvoyée : statut « À corriger », en attente de la personne', (await state(karim.id)).status === 'a_corriger' && /En attente de/.test(await line('Karim').innerText()))
  await line('Hugo').getByRole('button', { name: /^Valider/ }).click(); await wait(ap, 2500)
  check('validée : « Validée par … »', (await state(hugo.id)).status === 'validee' && /Validée par/.test(await line('Hugo').innerText()))

  // 5. Le membre est prévenu en direct, corrige, soumet à nouveau
  await page.getByText('ZZ Mercredi : précisez le projet').first().waitFor({ timeout: 15000 }).catch(() => {})
  check('motif affiché sans recharger, grille à nouveau modifiable', (await page.locator('main').getByText('ZZ Mercredi : précisez le projet').count()) >= 1 && (await page.locator('tbody input').count()) > 0)
  await page.goto(base + '/projets'); await wait(page)
  await page.getByRole('button', { name: /Notifications/ }).first().click(); await wait(page, 600)
  await page.getByText(/est à corriger : ZZ Mercredi/).first().click(); await wait(page, 2000)
  check('la notification ouvre la bonne semaine', page.url().includes(`date=${MON}`), page.url())
  const cell = page.locator('tbody input').nth(4); await cell.fill('7'); await cell.press('Enter'); await wait(page, 2000)
  check('correction enregistrée', (await sql(`select duration_minutes m from public.time_entries where user_id='${karim.id}' and work_date='${FRI}'`))[0].m === 420)
  await page.getByRole('button', { name: 'Soumettre ma semaine' }).click(); await page.getByRole('dialog').getByRole('button', { name: 'Soumettre', exact: true }).click(); await wait(page, 2000)
  check('soumise à nouveau', (await state(karim.id)).status === 'soumise')

  // 6. Valider, puis rouvrir depuis le détail
  await line('Karim').getByRole('button', { name: /^Valider/ }).waitFor({ timeout: 15000 }).catch(() => {})
  check('la page de validation se met à jour seule', (await line('Karim').getByRole('button', { name: /^Valider/ }).count()) === 1)
  await line('Karim').getByRole('button', { name: /^Valider/ }).click(); await wait(ap, 2500)
  await line('Karim').getByRole('button', { name: /^Voir le détail de/ }).click()
  const det = ap.getByRole('dialog', { name: /^Détail : / }); await det.getByText('Historique').waitFor(); await wait(ap)
  check('historique : soumise, renvoyée avec motif, soumise, validée', (await det.locator('ul').first().getByRole('listitem').count()) === 4 && /Renvoyée à corriger[\s\S]*ZZ Mercredi/.test(await det.innerText()))
  check('accessibilité : détail', (await axeBad(ap)).length === 0, (await axeBad(ap)).join(' | '))
  await shot(ap, 'detail')
  await det.getByRole('button', { name: 'Rouvrir la semaine' }).click(); await wait(ap, 2500)
  check('rouverte : à nouveau en brouillon', (await state(karim.id)).status === 'brouillon')
  await ap.keyboard.press('Escape')
  await ap.getByRole('tab', { name: 'Heures par jour' }).click(); await ap.locator('tfoot').waitFor()
  check('onglet « Heures par jour » : total de l’équipe', /49 h/.test(await ap.locator('tfoot').innerText()), await ap.locator('tfoot').innerText())

  // 7. Tablette et mobile
  for (const [name, size] of [['tablette', { width: 820, height: 1180 }], ['mobile', { width: 390, height: 844 }]]) {
    const m = await login(browser, base, 'demo.lea@kwark.education', size); sessions.push(m)
    for (const [what, path, ready] of [['feuille', `/feuille-de-temps?vue=semaine&date=${MON}`, 'État de la semaine'], ['validation', `/feuilles-equipe?semaine=${MON}`, null]]) {
      await m.page.goto(base + path)
      if (ready) await m.page.getByRole('list', { name: ready }).waitFor({ timeout: 25000 }); else await m.page.locator('main table').waitFor({ timeout: 25000 })
      await wait(m.page, 1500)
      check(`${name} · ${what} : pas de débordement, accessibilité`, await noOverflow(m.page) && (await axeBad(m.page)).length === 0, (await axeBad(m.page)).join(' | '))
      await shot(m.page, `${what}-${name}`)
    }
  }
  const errs = sessions.flatMap((s) => s.errors)
  check('aucune erreur dans la console', errs.length === 0, errs.slice(0, 3).join(' | '))
} catch (e) {
  check('le test va jusqu’au bout', false, String(e).slice(0, 500))
  if (out) for (const [i, s] of sessions.entries()) await s.page.screenshot({ path: `${out}lotN-echec-${i}.png` }).catch(() => {})
} finally {
  // Remise en l'état : uniquement la semaine de test des comptes de démonstration.
  if (ids.length) {
    const list = ids.map((i) => `'${i}'`).join(',')
    await sql(`delete from public.timesheet_weeks where week_start = '${MON}' and user_id in (${list})`)
    await sql(`delete from public.timesheet_week_events where week_start = '${MON}' and user_id in (${list})`)
    await sql(`delete from public.notifications where week_start = '${MON}' and user_id in (${list})`)
    await sql(`delete from public.time_entries where activity_label like 'ZZ n %' and user_id in (${list})`)
  }
  if (lea) await sql(`update public.profiles set role = '${lea.role}' where id = '${lea.id}'`)
  await browser.close(); server.kill()
}
process.exit(done() ? 0 : 1)
