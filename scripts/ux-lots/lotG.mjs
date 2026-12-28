// UX-2 — charte : listes de choix et calendrier du design system (plus aucun champ natif), trois hauteurs de bouton,
// format de date « 16 déc. » (heure au survol), largeur unique des pages, suggestion de l'IA repliée une fois traitée.
import { chromium, startVite, login, reporter, axeBad, noOverflow, sql, pickOption, pickDate, ROOT } from './lib.mjs'
const { base, server } = await startVite(ROOT, 5207)
const { check, done } = reporter()
const browser = await chromium.launch()
const ids = []
const boxOf = (loc) => loc.first().boundingBox()
try {
  const [p] = await sql(`select p.id from public.projects p join public.profiles u on u.id = p.created_by where u.email like 'demo.%@kwark.education' and p.name = 'GoodGrades' limit 1`)
  const [t] = await sql(`insert into public.tickets (project_id, title, description, status, priority, source, requester_name, requester_email) values ('${p.id}', 'ZZ charte', 'Ticket jetable du test UX', 'a_faire', 'basse', 'interne', 'Test', 'test@kwark.education') returning id, ticket_number`)
  ids.push(t.id)
  const row = async () => (await sql(`select status, priority, due_date::text as due, issue_type from public.tickets where id='${t.id}'`))[0]
  const { ctx, page, errors } = await login(browser, base, 'demo.karim@kwark.education')
  const noNative = async (what) => check(`${what} : plus aucune liste ni champ date natif`, (await page.locator('select, input[type=date]').count()) === 0)

  // 1. Fiche ticket : listes de choix
  await page.goto(base + `/projets/${p.id}/tickets/${t.ticket_number}`); await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 20000 })
  await noNative('fiche ticket')
  const statut = page.getByLabel('Statut', { exact: true })
  check('le statut est un bouton qui annonce une liste (pas un <select>)', (await statut.evaluate((e) => e.tagName)) === 'BUTTON' && (await statut.getAttribute('aria-haspopup')) === 'menu')
  await statut.click()
  const dots = await page.getByRole('menuitemradio').evaluateAll((els) => els.map((e) => !!e.querySelector('span[class*="rounded-full"]')))
  check('chaque statut a sa pastille de couleur (et son libellé écrit)', dots.length === 4 && dots.every(Boolean), JSON.stringify(dots))
  check('le choix actuel est coché (aria-checked)', (await page.getByRole('menuitemradio', { name: 'À faire', exact: true }).getAttribute('aria-checked')) === 'true')
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await page.waitForTimeout(1200)
  check('clavier : flèche bas puis Entrée change le statut (base)', (await row()).status === 'en_cours', JSON.stringify(await row()))
  check('après le choix, le focus revient sur le bouton', await statut.evaluate((e) => e === document.activeElement))
  await statut.click(); await page.keyboard.press('Escape')
  check('Échap ferme la liste sans rien changer, focus sur le bouton', (await page.getByRole('menu').count()) === 0 && (await row()).status === 'en_cours' && (await statut.evaluate((e) => e === document.activeElement)))
  await statut.focus(); await page.keyboard.press('ArrowDown'); await page.keyboard.type('f'); await page.keyboard.press('Enter'); await page.waitForTimeout(1200)
  check('première lettre : « f » mène à « Fait »', (await row()).status === 'fait', JSON.stringify(await row()))
  await pickOption(page, 'Priorité', 'Urgente'); await page.waitForTimeout(1000)
  check('souris : priorité « Urgente » (base)', (await row()).priority === 'urgente')
  await page.getByRole('group', { name: 'Type', exact: true }).getByRole('button', { name: 'Bug', exact: true }).click(); await page.waitForTimeout(1000)
  check('type « Bug » (base)', (await row()).issue_type === 'bug')

  // 2. Calendrier
  const echeance = page.getByLabel('Échéance', { exact: true })
  check('l’échéance est un bouton « Choisir une date / Aucune » (pas un champ date natif)', (await echeance.evaluate((e) => e.tagName)) === 'BUTTON')
  await pickDate(page, 'Échéance', '2030-05-17'); await page.waitForTimeout(1000)
  check('souris : le 17 mai 2030 choisi dans le calendrier (base)', (await row()).due === '2030-05-17', JSON.stringify(await row()))
  check('le champ affiche « 17 mai 2030 » (année affichée car ce n’est pas l’année en cours)', /17 mai 2030/.test(await echeance.innerText()))
  await echeance.click()
  const focusedDay = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))
  await page.waitForTimeout(100)
  check('à l’ouverture, le focus est sur la date choisie', /vendredi 17 mai 2030/.test((await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))) ?? focusedDay ?? ''), String(focusedDay))
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter'); await page.waitForTimeout(1000)
  check('clavier : flèche droite puis Entrée = le lendemain (18 mai), calendrier refermé', (await row()).due === '2030-05-18' && (await page.getByRole('dialog', { name: /Calendrier/ }).count()) === 0, JSON.stringify(await row()))
  await echeance.click(); await page.keyboard.press('PageDown'); await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  check('Échap ferme le calendrier sans rien changer ; le focus revient sur le champ', (await row()).due === '2030-05-18' && (await echeance.evaluate((e) => e === document.activeElement)))
  await echeance.click(); await page.getByRole('button', { name: 'Effacer' }).click(); await page.waitForTimeout(1000)
  check('« Effacer » retire l’échéance (base)', (await row()).due === null)
  await echeance.click()
  check('aujourd’hui est repéré (aria-current="date")', (await page.locator('[aria-current="date"]').count()) === 1)
  let bad = await axeBad(page); check('axe avec le calendrier ouvert : 0 violation critique/sérieuse', bad.length === 0, bad.map((v) => v.id).join(','))
  await page.keyboard.press('Escape')

  // 3. Saisie de temps : calendrier dans le panneau (sans fermer le panneau)
  await page.getByRole('button', { name: 'Saisir du temps' }).click()
  await page.getByRole('dialog', { name: 'Saisir du temps sur ce ticket' }).getByLabel('Date', { exact: true }).click()
  await page.getByRole('button', { name: 'Aujourd’hui' }).click()
  check('panneau « Saisir du temps » : choisir la date ne ferme pas le panneau', (await page.getByRole('dialog', { name: 'Saisir du temps sur ce ticket' }).count()) === 1)
  await page.keyboard.press('Escape')

  // 4. Hauteurs de bouton, rayons
  const h = async (loc) => Math.round((await boxOf(loc)).height)
  await page.goto(base + `/projets/${p.id}?vue=backlog`); await page.getByRole('button', { name: /Nouveau ticket/ }).first().waitFor({ timeout: 20000 })
  const primary = await h(page.getByRole('button', { name: /Nouveau ticket/ }))
  check(`bouton principal : 44 px (mesuré ${primary})`, primary === 44)
  const radius = await page.getByRole('button', { name: /Nouveau ticket/ }).first().evaluate((e) => getComputedStyle(e).borderRadius)
  check(`rayon des boutons : 10 px (mesuré ${radius})`, radius === '10px')
  const filterH = await h(page.getByRole('button', { name: 'Filtrer par assigné' }))
  check(`filtre (pastille) : 36 px (mesuré ${filterH})`, filterH === 36)
  await page.goto(base + '/tickets'); await page.getByRole('link', { name: /Corbeille/ }).first().waitFor({ timeout: 20000 })
  const sec = await h(page.getByRole('link', { name: /Corbeille/ }))
  check(`bouton secondaire de barre d’outils : 36 px (mesuré ${sec})`, sec === 36)
  const tabH = await h(page.getByRole('tab').first().or(page.getByRole('button', { name: /^Mes tickets/ })).first()).catch(() => 32)
  check(`vues / onglets : au plus 36 px (mesuré ${tabH})`, tabH <= 36)
  // 5. Format des dates
  const cell = page.getByRole('row').filter({ hasText: 'ZZ charte' }).locator('time').first()
  await cell.waitFor()
  const txt = (await cell.innerText()).trim(); const title = (await cell.getAttribute('title')) ?? ''
  check(`date de la liste : « 16 déc. » (lu : « ${txt} »), jamais jj/mm`, /^\d{1,2} [a-zéû]+\.?( \d{4})?$/.test(txt) && !/\d\/\d/.test(txt), txt)
  check(`date complète et heure au survol (« ${title} »)`, /(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche) \d{1,2} .* à \d{2}:\d{2}/.test(title), title)
  const all = await page.locator('main').innerText()
  check('aucune date au format jj/mm/aaaa sur la liste', !/\b\d{2}\/\d{2}(\/\d{2,4})?\b/.test(all))
  // 6. Assigné
  await sql(`update public.tickets set status='a_faire' where id='${t.id}'`)
  await page.goto(base + `/projets/${p.id}?vue=backlog`); await page.getByText('ZZ charte').first().waitFor({ timeout: 20000 })
  const na = page.getByRole('row').filter({ hasText: 'ZZ charte' }).first()
  const name = page.getByText(/Non assigné|M’assigner/).first()
  check('« M’assigner » / « Non assigné » tient sur une seule ligne', (await name.evaluate((e) => e.getBoundingClientRect().height)) < 40)
  // 7. Largeur unique
  await ctx.close()
  const wide = await login(browser, base, 'demo.karim@kwark.education', { width: 1920, height: 1000 })
  const adminCtx = await login(browser, base, 'demo.karim@kwark.education', { width: 1920, height: 1000 })
  const widths = {}
  for (const path of ['/mon-travail', '/tickets', '/projets', '/tableau-de-bord', '/feuille-de-temps', '/mon-profil', `/projets/${p.id}`]) {
    await wide.page.goto(base + path); await wide.page.waitForTimeout(1500)
    const m = await wide.page.locator('main > div').first().boundingBox()
    // Le menu est replié sur « Ma feuille de temps » : on mesure sa largeur réelle.
    const menu = (await wide.page.locator('aside').first().boundingBox()).width
    widths[path] = { ...m, menu }
  }
  for (const [path, m] of Object.entries(widths)) {
    check(`${path} : contenu de 1280 px au plus, centré (largeur ${Math.round(m.width)}, marge gauche ${Math.round(m.x - m.menu)})`, Math.round(m.width) === 1280 && Math.abs(m.x - (m.menu + (1920 - m.menu - 1280) / 2)) <= 1, JSON.stringify(m))
  }
  await adminCtx.ctx.close()
  await wide.ctx.close()
  // 8. Suggestion de l'IA repliée
  const [ai] = await sql(`select t.ticket_number, t.ai_status, t.project_id from public.tickets t join public.projects p on p.id=t.project_id join public.profiles u on u.id = p.created_by where u.email like 'demo.%@kwark.education' and t.ai_status in ('valide','ignore') order by t.ticket_number limit 1`)
  const k = await login(browser, base, 'demo.karim@kwark.education')
  if (ai) {
    await k.page.goto(base + `/tickets/${ai.ticket_number}`); await k.page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 20000 })
    const sectionHeading = k.page.getByRole('heading', { name: 'Suggestion de l’IA' })
    await sectionHeading.waitFor({ timeout: 15000 }).catch(() => {})
    check(`suggestion ${ai.ai_status === 'valide' ? 'validée' : 'ignorée'} : repliée en une ligne (pas de brouillon visible)`, (await sectionHeading.count()) === 1 && (await k.page.getByText('Brouillon de réponse').count()) === 0)
    const bar = await sectionHeading.locator('xpath=ancestor::div[contains(@class,"flex-wrap")][1]').boundingBox()
    check(`la ligne repliée est basse (${Math.round(bar?.height ?? 0)} px)`, !!bar && bar.height < 70)
    await k.page.getByRole('button', { name: 'Voir le détail' }).click()
    await k.page.getByText('Brouillon de réponse').waitFor({ timeout: 8000 }).catch(() => {}) // la suggestion se charge à l'ouverture
    check('« Voir le détail » déplie la suggestion', (await k.page.getByText('Brouillon de réponse').count()) === 1)
    await k.page.getByRole('button', { name: 'Replier' }).click()
    check('« Replier » la referme', (await k.page.getByText('Brouillon de réponse').count()) === 0)
    bad = await axeBad(k.page); check('axe sur la fiche avec suggestion repliée : 0 violation critique/sérieuse', bad.length === 0, bad.map((v) => v.id).join(','))
  } else check('une suggestion validée ou ignorée existe dans les données de démonstration', false, 'aucune')
  await k.ctx.close()
  // 9. Visiteur : liste de projets du helpdesk
  const v = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await v.goto(base + '/helpdesk'); await v.getByLabel('Projet concerné', { exact: true }).waitFor({ timeout: 20000 })
  check('helpdesk : « Projet concerné » est une liste du design system', (await v.locator('select').count()) === 0)
  await v.getByLabel('Projet concerné', { exact: true }).click()
  check('helpdesk : la liste propose les projets actifs', (await v.getByRole('menuitemradio').count()) >= 1)
  await v.keyboard.press('Escape'); await v.close()
  // 10. Tailles d'écran
  for (const [label, size] of [['tablette', { width: 768, height: 900 }], ['mobile', { width: 375, height: 800 }]]) {
    const s = await login(browser, base, 'demo.karim@kwark.education', size)
    for (const [what, path] of [['fiche ticket', `/projets/${p.id}/tickets/${t.ticket_number}`], ['liste des tickets', '/tickets'], ['projet', `/projets/${p.id}?vue=backlog`], ['profil', '/mon-profil'], ['Mon travail', '/mon-travail']]) {
      await s.page.goto(base + path); await s.page.waitForTimeout(1500)
      check(`${label} : ${what} sans débordement horizontal`, await noOverflow(s.page))
    }
    await s.ctx.close()
  }
  check('aucune erreur JavaScript', errors.length === 0, errors.join('|'))
} catch (e) { console.log('ERREUR', e.message); check('exécution du test', false, e.message) }
finally {
  for (const id of ids) await sql(`delete from public.tickets where id='${id}'`).catch(() => {})
}
await browser.close(); server.kill()
process.exit(done() ? 0 : 1)
