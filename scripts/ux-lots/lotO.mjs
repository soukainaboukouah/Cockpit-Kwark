// V2, lot 5 — thème sombre : menu du compte, choix gardé sur tous les appareils, contrastes de chaque écran.
import { chromium, startVite, login, reporter, axeBad, noOverflow, sql, ROOT } from './lib.mjs'
const { base, server } = await startVite(ROOT, 5211)
const { check, done } = reporter()
const browser = await chromium.launch()
const out = process.env.UX_CAPTURES ?? ''
const sessions = []
const wait = (page, ms = 1200) => page.waitForTimeout(ms)
const theme = (page) => page.evaluate(() => document.documentElement.dataset.theme ?? 'clair')
const bg = (page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
let people = []
try {
  people = await sql(`select id, email, role, theme from public.profiles where email in ('demo.karim@kwark.education','demo.lea@kwark.education','demo.hugo@kwark.education')`)
  const [karim, lea, hugo] = ['karim', 'lea', 'hugo'].map((n) => people.find((p) => p.email.startsWith(`demo.${n}`)))
  await sql(`update public.profiles set theme = 'clair' where id in ('${karim.id}','${lea.id}','${hugo.id}')`)
  await sql(`update public.profiles set role = 'super_admin' where id = '${lea.id}'`) // le temps du test
  const [proj] = await sql(`select p.id, max(t.ticket_number) as n from public.projects p join public.profiles u on u.id = p.created_by join public.tickets t on t.project_id = p.id where u.email like 'demo.%@kwark.education' and p.name = 'GoodGrades' group by p.id limit 1`)

  // 1. Menu du compte
  const k = await login(browser, base, 'demo.karim@kwark.education'); sessions.push(k)
  const { page } = k
  await wait(page, 2000)
  check('clair par défaut', (await theme(page)) === 'clair')
  const account = page.getByRole('button', { name: 'Mon compte' })
  const menu = page.getByRole('dialog', { name: 'Mon compte' })
  await account.click(); await menu.waitFor()
  check('menu : Mon profil, Clair / Sombre / Système, Se déconnecter', (await menu.getByRole('link', { name: 'Mon profil' }).count()) === 1 && (await menu.getByRole('group', { name: 'Apparence' }).getByRole('button').count()) === 3 && (await menu.getByRole('button', { name: 'Se déconnecter' }).count()) === 1)
  const light = await bg(page)
  await menu.getByRole('button', { name: 'Sombre' }).click()
  check('« Sombre » s’applique tout de suite', (await theme(page)) === 'sombre' && (await bg(page)) !== light)
  await wait(page, 1800)
  check('enregistré sur le profil', (await sql(`select theme from public.profiles where id='${karim.id}'`))[0].theme === 'sombre')
  if (out) await page.screenshot({ path: out + 'lotO-menu.png' })
  check('accessibilité : menu ouvert', (await axeBad(page)).length === 0, JSON.stringify((await axeBad(page)).map((v) => v.nodes.map((n) => n.failureSummary)).slice(0, 2)))
  await page.keyboard.press('Escape')
  check('Échap ferme le menu et rend le focus', (await menu.count()) === 0 && await account.evaluate((el) => el === document.activeElement))
  await page.reload({ waitUntil: 'commit' }); await page.waitForFunction(() => document.body)
  check('rechargement : sombre avant même le démarrage de l’application', await page.evaluate(() => document.documentElement.dataset.theme === 'sombre'))
  const k2 = await login(browser, base, 'demo.karim@kwark.education'); sessions.push(k2); await wait(k2.page, 2000)
  check('autre appareil : le choix suit la personne', (await theme(k2.page)) === 'sombre')

  // 2. Système
  await account.waitFor(); await wait(page); await account.click(); await menu.getByRole('button', { name: 'Système' }).click(); await wait(page, 1500)
  check('« Système » : appareil clair → clair', (await theme(page)) === 'clair')
  await page.emulateMedia({ colorScheme: 'dark' }); await wait(page, 300)
  check('« Système » : suit l’appareil sans recharger', (await theme(page)) === 'sombre')
  // Échec d'enregistrement : retour au thème précédent
  await page.route('**/rest/v1/profiles*', (r) => (r.request().method() === 'PATCH' ? r.abort('failed') : r.continue()))
  await menu.getByRole('button', { name: 'Clair' }).click(); await wait(page, 1500)
  check('échec réseau : message et retour au choix précédent', (await theme(page)) === 'sombre' && (await page.getByRole('alert').count()) >= 1)
  await page.unroute('**/rest/v1/profiles*')
  await menu.getByRole('button', { name: 'Se déconnecter' }).click(); await page.waitForURL(/connexion/)
  await wait(page, 800)
  check('déconnexion depuis le menu : écran de connexion en clair', (await theme(page)) === 'clair')

  // 3. Tous les écrans en sombre : contrastes et mise en page
  await sql(`update public.profiles set theme = 'sombre' where id in ('${karim.id}','${lea.id}','${hugo.id}')`)
  const screens = ['/mon-travail', '/tickets', `/tickets/${proj.n}`, '/projets', `/projets/${proj.id}?vue=backlog`, `/projets/${proj.id}?vue=sprint`, '/feuille-de-temps?vue=semaine', '/feuille-de-temps?vue=mois', '/feuilles-equipe', '/tableau-de-bord', '/mon-profil', '/administration', '/administration/journal-ia', '/administration/automatisations', '/tickets/corbeille', '/design-system', '/helpdesk']
  const visit = async (who, paths, size, label) => {
    const s = await login(browser, base, `demo.${who}@kwark.education`, size); sessions.push(s)
    for (const path of paths) {
      await s.page.goto(base + path); await s.page.locator('main h1').first().waitFor({ timeout: 25000 }).catch(() => {}); await wait(s.page, 2200)
      const bad = await axeBad(s.page)
      check(`${label} · ${path.replace(proj.id, ':id')}`, (await theme(s.page)) === 'sombre' && bad.length === 0 && await noOverflow(s.page), JSON.stringify(bad.flatMap((v) => v.nodes.slice(0, 4).map((n) => `${n.target} ${n.any?.[0]?.message ?? v.id}`))).slice(0, 900))
      if (out) await s.page.screenshot({ path: `${out}lotO-${label}-${path.replace(proj.id, 'id').replace(/[^a-z0-9]+/gi, '_')}.png`, fullPage: true })
    }
  }
  const desk = { width: 1440, height: 900 }, phone = { width: 390, height: 844 }
  await Promise.all([
    visit('lea', screens.slice(0, 6), desk, 'admin'),
    visit('lea', screens.slice(6, 12), desk, 'admin'),
    visit('lea', screens.slice(12), desk, 'admin'),
    visit('hugo', ['/helpdesk', '/mes-demandes', '/feuille-de-temps?vue=jour'], phone, 'collaborateur-mobile'),
  ])

  // 4. Fenêtres et listes ouvertes
  const a = sessions[sessions.length - 1].page
  await a.goto(base + '/feuille-de-temps?vue=jour'); await a.getByRole('button', { name: 'Ajouter une activité' }).first().click(); await wait(a)
  check('panneau « Ajouter une activité » lisible', (await axeBad(a)).length === 0, JSON.stringify((await axeBad(a)).flatMap((v) => v.nodes.slice(0, 3).map((n) => n.any?.[0]?.message))))
  if (out) await a.screenshot({ path: out + 'lotO-panneau.png' })
  const errs = sessions.flatMap((s) => s.errors)
  check('aucune erreur dans la console', errs.length === 0, errs.slice(0, 3).join(' | '))
} catch (e) {
  check('le test va jusqu’au bout', false, String(e).slice(0, 500))
} finally {
  for (const p of people) await sql(`update public.profiles set role = '${p.role}', theme = '${p.theme}' where id = '${p.id}'`)
  await browser.close(); server.kill()
}
process.exit(done() ? 0 : 1)
