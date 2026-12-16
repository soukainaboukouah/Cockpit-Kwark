// Lot I — « Ma feuille de temps » en trois vues (Jour, Semaine, Mois) avec barre commune.
import { readFileSync } from 'node:fs'
import { chromium, startVite, login, reporter, axeBad, noOverflow, sql, pickDate, ROOT } from './lib.mjs'
const { base, server } = await startVite(ROOT, 5201)
const { check, done } = reporter()
const browser = await chromium.launch()
const startedAt = new Date(Date.now() - 60000).toISOString()
let karimId = null
const DAY = '2027-03-08' // un lundi sans aucune saisie
try {
  const [karim] = await sql(`select id from public.profiles where email = 'demo.karim@kwark.education'`)
  karimId = karim.id
  const { ctx, page, errors } = await login(browser, base, 'demo.karim@kwark.education')
  const heading = page.getByRole('heading', { level: 1, name: 'Ma feuille de temps' })
  const tab = (n) => page.getByRole('tab', { name: n })

  // 1. Adresse et mémorisation
  await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('kboard:vue-temps:')).forEach((k) => localStorage.removeItem(k)))
  await page.goto(base + '/feuille-de-temps'); await heading.waitFor({ timeout: 20000 })
  await page.waitForFunction(() => location.search.includes('vue=') && location.search.includes('date='))
  check('sans paramètre : la semaine s’affiche et l’adresse contient la vue et la date', (await tab('Semaine').getAttribute('aria-selected')) === 'true' && /vue=semaine&date=\d{4}-\d{2}-\d{2}/.test(page.url()), page.url())
  check('trois vues proposées : Jour, Semaine, Mois', (await page.getByRole('tab').count()) === 3)
  await page.getByRole('region', { name: 'Synthèse de la semaine' }).waitFor({ timeout: 20000 }).catch(() => {})
  check('vue Semaine : colonnes « Projet / activité » et « Total » collées (sticky)', await page.evaluate(() => { const ths = [...document.querySelectorAll('table thead th')]; const first = ths[0], last = ths[ths.length - 1]; return getComputedStyle(first).position === 'sticky' && getComputedStyle(last).position === 'sticky' }))

  // 2. Vue Mois
  await tab('Mois').click(); await page.getByText('Total du mois').waitFor({ timeout: 15000 })
  check('vue Mois : l’adresse change (vue=mois) et le calendrier s’affiche', /vue=mois/.test(page.url()) && (await page.getByRole('table').count()) === 1)
  check('vue Mois : total du mois et répartition par type', (await page.getByText('Total du mois').count()) === 1 && (await page.getByText('Répartition par type d’activité').count()) === 1)
  check('vue Mois : chaque jour a un libellé écrit (Complet / Partiel / Vide)', (await page.getByText(/^(Complet|Partiel|Vide)$/).count()) >= 15)
  const title = async () => (await page.locator('h2[aria-live="polite"]').innerText()).trim()
  const t0 = await title()
  await page.getByRole('button', { name: 'Précédent : mois' }).click(); await page.waitForTimeout(400)
  const t1 = await title()
  check('mois précédent : le titre change', t1 !== t0, `${t0} → ${t1}`)
  await page.getByRole('button', { name: 'Aujourd’hui' }).click(); await page.waitForTimeout(400)
  check('« Aujourd’hui » revient au mois courant', (await title()) === t0)
  check('« Aujourd’hui » est désactivé quand on y est déjà', await page.getByRole('button', { name: 'Aujourd’hui' }).isDisabled())

  // 3. Calendrier de la barre
  await tab('Jour').click(); await page.waitForTimeout(300)
  await pickDate(page, 'Aller à une date', DAY); await page.waitForTimeout(600)
  check('calendrier : l’adresse prend la date choisie', page.url().includes(`date=${DAY}`) && page.url().includes('vue=jour'), page.url())
  check('vue Jour : le titre est le jour choisi', /lundi 8 mars 2027/i.test(await title()), await title())

  // 4. Vue Jour : saisies
  await page.getByText('Aucune activité ce jour-là').waitFor({ timeout: 15000 })
  check('vue Jour vide : message clair et bouton « Ajouter une activité »', (await page.getByRole('button', { name: 'Ajouter une activité' }).count()) >= 1)
  const drawer = page.getByRole('dialog', { name: 'Ajouter une activité' })
  const add = async (label, start, duration, comment = '', type = /^Réunion/) => {
    await page.getByRole('button', { name: 'Ajouter une activité' }).first().click(); await drawer.waitFor()
    await drawer.getByRole('radio', { name: type }).check({ force: true })
    await drawer.getByLabel('Libellé').fill(label)
    if (start) await drawer.getByLabel('Heure de début (facultatif)').fill(start)
    await drawer.getByLabel('Durée', { exact: true }).fill(duration)
    if (comment) await drawer.getByLabel('Commentaire (facultatif)').fill(comment)
    await drawer.getByRole('button', { name: 'Ajouter', exact: true }).click()
  }
  await page.getByRole('button', { name: 'Ajouter une activité' }).first().click(); await drawer.waitFor()
  check('panneau : le focus entre dans le panneau', await drawer.evaluate((el) => el.contains(document.activeElement)))
  await drawer.getByRole('radio', { name: /^Réunion/ }).check({ force: true })
  await drawer.getByRole('button', { name: 'Ajouter', exact: true }).click()
  check('formulaire vide : libellé et durée signalés sous les champs', (await drawer.getByText(/Indiquez un libellé/).count()) === 1 && (await drawer.getByText(/Indiquez une durée/).count()) === 1)
  await drawer.getByLabel('Libellé').fill('ZZ Réunion A'); await drawer.getByLabel('Heure de début (facultatif)').fill('25:00'); await drawer.getByLabel('Durée', { exact: true }).fill('20 min')
  await drawer.getByRole('button', { name: 'Ajouter', exact: true }).click()
  check('heure inexistante et durée hors pas de 15 min : messages clairs', (await drawer.getByText(/n’existe pas/).count()) === 1 && (await drawer.getByText(/multiple de 15 minutes/).count()) === 1)
  await drawer.getByLabel('Heure de début (facultatif)').fill('9h30'); await drawer.getByLabel('Durée', { exact: true }).fill('1h30'); await drawer.getByLabel('Commentaire (facultatif)').fill('ZZ premier point')
  await drawer.getByRole('button', { name: 'Ajouter', exact: true }).click(); await drawer.waitFor({ state: 'detached' }); await page.waitForTimeout(800)
  const list = page.getByRole('list', { name: 'Activités du jour' })
  check('saisie ajoutée : durée, heure de début et commentaire affichés', /1,5 h/.test(await list.innerText()) && /dès 09:30/.test(await list.innerText()) && /ZZ premier point/.test(await list.innerText()))
  check('saisie enregistrée en base avec l’heure de début', (await sql(`select count(*)::int n from public.time_entries where user_id='${karimId}' and work_date='${DAY}' and start_time='09:30' and duration_minutes=90`))[0].n === 1)
  await add('ZZ Formation B', '14:00', '2', '', /^Formation/); await page.waitForTimeout(800)
  check('deux activités : le total du jour les additionne (3,5 h) et l’ordre suit l’heure de début', /Total du jour\s*3,5 h/.test(await page.innerText('main')) && (await list.getByRole('listitem').first().innerText()).includes('ZZ Réunion A'))
  await page.getByRole('button', { name: 'Ajouter une activité' }).first().click(); await drawer.waitFor()
  await drawer.getByRole('radio', { name: /^Tâche/ }).check({ force: true }); await drawer.getByLabel('Libellé').fill('ZZ Trop long'); await drawer.getByLabel('Durée', { exact: true }).fill('21')
  await drawer.getByRole('button', { name: 'Ajouter', exact: true }).click(); await page.waitForTimeout(1200)
  check('24 h dépassées : refus avec un message en français dans le panneau', (await drawer.getByRole('alert').filter({ hasText: /Maximum 24 h/ }).count()) === 1)
  await drawer.getByRole('button', { name: 'Annuler' }).click(); await drawer.waitFor({ state: 'detached' })
  // modifier
  await list.getByRole('button', { name: /^Modifier la saisie : ZZ Formation B/ }).click()
  const edit = page.getByRole('dialog', { name: 'Modifier la saisie' }); await edit.waitFor()
  check('modification : le formulaire est prérempli (durée 2, libellé)', (await edit.getByLabel('Durée', { exact: true }).inputValue()) === '2' && (await edit.getByLabel('Libellé').inputValue()) === 'ZZ Formation B')
  await edit.getByLabel('Durée', { exact: true }).fill('1'); await edit.getByRole('button', { name: 'Enregistrer' }).click(); await edit.waitFor({ state: 'detached' }); await page.waitForTimeout(800)
  check('modification enregistrée : total 2,5 h', /Total du jour\s*2,5 h/.test(await page.innerText('main')))
  // supprimer
  await list.getByRole('button', { name: /^Supprimer la saisie : ZZ Formation B/ }).click()
  const confirm = page.getByRole('dialog', { name: 'Supprimer cette saisie ?' }); await confirm.waitFor()
  await confirm.getByRole('button', { name: 'Supprimer' }).click(); await confirm.waitFor({ state: 'detached' }); await page.waitForTimeout(800)
  check('suppression : il ne reste qu’une saisie (1,5 h)', (await list.getByRole('listitem').count()) === 1 && /Total du jour\s*1,5 h/.test(await page.innerText('main')))
  // 2e saisie dans la même ligne pour la case multiple
  await add('ZZ Réunion A', '', '0,5'); await page.waitForTimeout(800)
  check('objectif du jour affiché (barre de progression)', (await page.getByRole('progressbar', { name: /objectif du jour/ }).count()) === 1)

  // 5. Vue Semaine : case à plusieurs saisies
  await tab('Semaine').click(); await page.getByRole('table').waitFor({ timeout: 15000 })
  const multi = page.getByRole('button', { name: /^Détail des 2 saisies, ZZ Réunion A/ })
  await multi.waitFor({ timeout: 15000 })
  check('case à plusieurs saisies : affiche le total (2 h) et un bouton de détail', /2/.test(await multi.innerText()))
  check('vue Semaine : la date de la barre est conservée (semaine du 8 mars)', /Semaine 10/.test(await title()), await title())
  await multi.click()
  const detail = page.getByRole('dialog', { name: /ZZ Réunion A/ }); await detail.waitFor()
  check('détail de la case : deux saisies listées avec « Ajouter »', (await detail.getByRole('listitem').count()) === 2 && (await detail.getByRole('button', { name: 'Ajouter' }).count()) === 1)
  await detail.getByRole('button', { name: 'Ajouter' }).click()
  const d2 = page.getByRole('dialog', { name: 'Ajouter une activité' }); await d2.waitFor()
  check('« Ajouter » depuis la case : libellé et type repris de la ligne', (await d2.getByLabel('Libellé').inputValue()) === 'ZZ Réunion A' && await d2.getByRole('radio', { name: /^Réunion/ }).isChecked())
  await d2.getByLabel('Durée', { exact: true }).fill('1'); await d2.getByRole('button', { name: 'Ajouter', exact: true }).click(); await d2.waitFor({ state: 'detached' }); await page.waitForTimeout(800)
  const detail2 = page.getByRole('dialog', { name: /ZZ Réunion A/ }); await detail2.waitFor()
  check('après l’ajout, le détail se rouvre avec 3 saisies (total 3 h)', (await detail2.getByRole('listitem').count()) === 3 && /Total : 3 h/.test(await detail2.innerText()))
  await detail2.getByRole('button', { name: 'Fermer' }).last().click(); await detail2.waitFor({ state: 'detached' })
  check('le total de la case est mis à jour dans la grille (3)', /^3/.test((await page.getByRole('button', { name: /^Détail des 3 saisies, ZZ Réunion A/ }).innerText()).trim()))
  // saisie rapide dans une case vide (comportement d'avant conservé)
  await page.getByRole('button', { name: 'Ajouter une ligne' }).click()
  const line = page.getByRole('dialog', { name: 'Ajouter une ligne' }); await line.waitFor()
  await line.getByRole('radio', { name: /^Tâche/ }).check({ force: true }); await line.getByLabel('Libellé').fill('ZZ Ligne grille')
  await line.getByRole('group', { name: 'Heures de la semaine' }).getByRole('textbox').nth(1).fill('1h'); await line.getByRole('button', { name: 'Ajouter la ligne' }).click(); await line.waitFor({ state: 'detached' }); await page.waitForTimeout(1200)
  check('grille : la saisie dans une case (mardi) est enregistrée comme avant', (await sql(`select count(*)::int n from public.time_entries where user_id='${karimId}' and work_date='2027-03-09' and activity_label='ZZ Ligne grille' and duration_minutes=60`))[0].n === 1)
  // en-tête de jour = vue Jour
  await page.getByRole('link', { name: /^mar 9 mars.*ouvrir la journée/i }).click(); await page.waitForTimeout(500)
  check('clic sur l’en-tête d’un jour : vue Jour de ce jour', page.url().includes('vue=jour') && page.url().includes('date=2027-03-09'), page.url())

  // 6. Vue Mois : jours et semaines cliquables
  await page.goto(base + `/feuille-de-temps?vue=mois&date=${DAY}`); await page.getByText('Total du mois').waitFor({ timeout: 15000 })
  const cell = page.getByRole('link', { name: /^lundi 8 mars/ })
  const cellText = (await cell.innerText()).replace(/\s+/g, ' ')
  check('vue Mois : le 8 mars affiche son total (3 h) et « Partiel » écrit en toutes lettres', / 3 h/.test(cellText) && /Partiel/.test(cellText), cellText)
  check('vue Mois : total du mois = 4 h (3 h + 1 h)', /4 h/.test(await page.getByText('Total du mois').locator('xpath=..').innerText()))
  check('vue Mois : la répartition liste Réunion et Tâche', /Réunion/.test(await page.getByText('Répartition par type d’activité').locator('xpath=..').innerText()) && /Tâche/.test(await page.getByText('Répartition par type d’activité').locator('xpath=..').innerText()))
  await page.getByRole('link', { name: /^S10 : ouvrir la semaine 10/ }).click(); await page.waitForTimeout(500)
  check('clic sur S10 : vue Semaine', page.url().includes('vue=semaine') && page.url().includes('date=2027-03-08'), page.url())
  await page.goBack(); await page.getByText('Total du mois').waitFor({ timeout: 10000 })
  await cell.click(); await page.waitForTimeout(500)
  check('clic sur un jour du calendrier : vue Jour', page.url().includes('vue=jour') && page.url().includes(`date=${DAY}`), page.url())

  // 7. Vue mémorisée par personne
  await tab('Mois').click(); await page.waitForTimeout(300)
  await page.goto(base + '/feuille-de-temps'); await heading.waitFor()
  await page.waitForFunction(() => location.search.includes('vue='))
  check('vue mémorisée : sans paramètre, on retrouve la dernière vue (Mois)', (await tab('Mois').getAttribute('aria-selected')) === 'true', page.url())

  // 8. Export CSV de la période affichée
  const csvOf = async (url) => {
    await page.goto(base + url); await heading.waitFor(); await page.waitForTimeout(1500)
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter en CSV' }).click()])
    return { name: dl.suggestedFilename(), text: readFileSync(await dl.path(), 'utf8') }
  }
  const month = await csvOf(`/feuille-de-temps?vue=mois&date=${DAY}`)
  check('CSV du mois : nom du fichier avec la période, BOM, séparateur « ; »', month.name === 'ma-feuille-de-temps_2027-03-01_au_2027-03-31.csv' && month.text.startsWith('﻿') && month.text.split('\r\n')[0].includes(';'), month.name)
  check('CSV du mois : contient la saisie ZZ avec l’heure de début', /2027-03-08;09:30;Réunion;Hors projet;;ZZ Réunion A/.test(month.text), month.text.slice(0, 400))
  const day = await csvOf(`/feuille-de-temps?vue=jour&date=2027-03-09`)
  check('CSV du jour : seulement le 9 mars (pas le 8)', day.name === 'ma-feuille-de-temps_2027-03-09_au_2027-03-09.csv' && /ZZ Ligne grille/.test(day.text) && !/2027-03-08/.test(day.text))
  const week = await csvOf(`/feuille-de-temps?vue=semaine&date=${DAY}`)
  check('CSV de la semaine : les deux jours', /2027-03-08/.test(week.text) && /2027-03-09/.test(week.text))

  // 9. Clavier
  await page.goto(base + `/feuille-de-temps?vue=jour&date=${DAY}`); await heading.waitFor()
  await tab('Jour').focus(); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(500)
  check('clavier : flèche droite sur les onglets passe à la vue suivante (Semaine)', page.url().includes('vue=semaine') && (await tab('Semaine').getAttribute('aria-selected')) === 'true')
  await page.getByRole('button', { name: 'Suivant : semaine' }).focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(500)
  check('clavier : Entrée sur « Suivant » avance d’une semaine', page.url().includes('date=2027-03-15'), page.url())

  // 10. Accessibilité et 3 tailles d’écran
  for (const [name, url] of [['Jour', `?vue=jour&date=${DAY}`], ['Semaine', `?vue=semaine&date=${DAY}`], ['Mois', `?vue=mois&date=${DAY}`]]) {
    for (const [label, size] of [['ordinateur', { width: 1440, height: 900 }], ['tablette', { width: 768, height: 1024 }], ['mobile', { width: 375, height: 800 }]]) {
      const s = await login(browser, base, 'demo.karim@kwark.education', size)
      await s.page.goto(base + '/feuille-de-temps' + url); await s.page.getByRole('heading', { level: 1, name: 'Ma feuille de temps' }).waitFor({ timeout: 20000 }); await s.page.waitForTimeout(1500)
      const bad = await axeBad(s.page)
      check(`${name} · ${label} : aucune violation axe grave`, bad.length === 0, bad.map((v) => v.id + ' ' + v.nodes[0]?.html.slice(0, 80)).join(' | '))
      check(`${name} · ${label} : pas de défilement horizontal de la page`, await noOverflow(s.page))
      check(`${name} · ${label} : aucune erreur JavaScript`, s.errors.length === 0, s.errors.join(' | '))
      await s.ctx.close()
    }
  }
  check('aucune erreur JavaScript pendant le parcours', errors.length === 0, errors.join(' | '))
  await ctx.close()
} finally {
  if (karimId) await sql(`delete from public.time_entries where user_id='${karimId}' and created_at >= '${startedAt}'`).catch(() => {})
  await browser.close(); server.kill()
}
done()
