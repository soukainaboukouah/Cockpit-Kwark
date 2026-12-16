#!/usr/bin/env node
// Test des composants de base (Menu, Toast, Popover, Panneau latéral) dans un vrai navigateur.
// Usage : npm run test:socle   (ne demande ni connexion, ni base de données)
// Captures : docs/captures/socle/ — Rapport : affiché dans le terminal, code de sortie 1 si un contrôle échoue.
import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'

const PORT = 5199
const URL = `http://127.0.0.1:${PORT}/tests/socle/index.html`
const OUT = path.resolve('docs/captures/socle')
await mkdir(OUT, { recursive: true })

const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail })
  console.log((ok ? 'OK   ' : 'ÉCHEC') + ' ' + name + (ok ? '' : '  → ' + detail))
}
const activeLabel = (page) => page.evaluate(() => { const a = document.activeElement; return a ? (a.getAttribute('aria-label') || a.textContent || a.tagName).trim().slice(0, 60) : null })
const overflowX = (page) => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
const inter = (a, b) => !(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y)

// Serveur de développement local, arrêté à la fin quoi qu'il arrive.
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' })
const stop = () => server.kill()
process.on('exit', stop)
for (let i = 0; ; i++) {
  try { if ((await fetch(URL)).ok) break } catch { /* le serveur démarre */ }
  if (i > 60) { console.error('❌ Le serveur de développement ne démarre pas.'); stop(); process.exit(1) }
  await new Promise((r) => setTimeout(r, 500))
}

let exitCode = 1
try {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(URL)
  await page.waitForSelector('text=Toasts')

  /* ---------- MENU ---------- */
  const trigger = page.getByRole('button', { name: 'Actions du ticket #1628' })
  await trigger.focus()
  await page.keyboard.press('Enter')
  const menu = page.getByRole('menu', { name: 'Actions du ticket #1628' })
  check('menu : Entrée ouvre le menu', await menu.isVisible())
  check('menu : le bouton annonce aria-expanded=true', (await trigger.getAttribute('aria-expanded')) === 'true')
  check('menu : le focus est sur la première action', (await activeLabel(page)) === 'Ouvrir', await activeLabel(page))
  const labels = await menu.locator('[role=menuitem],[role=separator]').evaluateAll((els) => els.map((e) => (e.getAttribute('role') === 'separator' ? '—' : e.textContent.trim())))
  check('menu : « Supprimer » est en dernier, précédé d’un séparateur (même donné en premier)', labels.slice(-2).join('|') === '—|Supprimer le ticket', labels.join(' | '))
  const heights = await menu.locator('[role=menuitem]').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)))
  check('menu : chaque action fait au moins 38 px de haut', heights.every((h) => h >= 38), heights.join(','))
  const danger = await menu.getByRole('menuitem', { name: 'Supprimer le ticket' }).evaluate((e) => { const c = getComputedStyle(e); return c.color })
  check('menu : l’action dangereuse est rouge (#B4232A)', danger === 'rgb(180, 35, 42)', danger)
  await page.keyboard.press('ArrowDown'); check('menu : flèche bas → 2e action', (await activeLabel(page)) === 'M’assigner', await activeLabel(page))
  await page.keyboard.press('End'); check('menu : Fin → dernière action', (await activeLabel(page)) === 'Supprimer le ticket', await activeLabel(page))
  await page.keyboard.press('ArrowDown'); check('menu : flèche bas après la dernière revient à la première (l’action désactivée est sautée)', (await activeLabel(page)) === 'Ouvrir', await activeLabel(page))
  await page.keyboard.press('ArrowUp'); check('menu : flèche haut depuis la première → dernière', (await activeLabel(page)) === 'Supprimer le ticket', await activeLabel(page))
  await page.keyboard.press('Home'); await page.keyboard.press('c'); check('menu : la lettre « c » va à « Copier le lien »', (await activeLabel(page)) === 'Copier le lien', await activeLabel(page))
  const axeOpen = await new AxeBuilder({ page }).analyze()
  check('menu ouvert : axe sans erreur critique ou sérieuse', axeOpen.violations.filter((v) => ['critical', 'serious'].includes(v.impact)).length === 0, axeOpen.violations.map((v) => v.id + ':' + v.nodes.map((n) => n.target).join(';')).join(' / '))
  await page.screenshot({ type: 'jpeg', quality: 70, path: OUT + '/menu-ouvert.jpg' })
  await page.keyboard.press('Escape')
  check('menu : Échap ferme', !(await menu.isVisible().catch(() => false)))
  check('menu : le focus revient au bouton « ⋯ »', (await activeLabel(page)) === 'Actions du ticket #1628', await activeLabel(page))
  await page.keyboard.press('ArrowUp'); check('menu : flèche haut sur le bouton ouvre et va à la dernière action', (await activeLabel(page)) === 'Supprimer le ticket', await activeLabel(page))
  await page.keyboard.press('Tab'); check('menu : Tab ferme le menu', !(await menu.isVisible().catch(() => false)))
  check('menu : après Tab, le focus est sur le bouton', (await activeLabel(page)) === 'Actions du ticket #1628', await activeLabel(page))

  /* ---------- TOAST ---------- */
  await trigger.click(); await page.getByRole('menuitem', { name: 'M’assigner' }).click()
  await page.waitForSelector('[role=status] >> text=Ticket assigné à vous.')
  check('toast : le message apparaît dans la zone annoncée (status)', true)
  check('menu : après un choix, le focus revient au bouton', (await activeLabel(page)) === 'Actions du ticket #1628', await activeLabel(page))
  await page.getByRole('button', { name: 'Succès avec « Annuler »' }).click()
  await page.waitForSelector('text=Ticket #1628 placé dans la corbeille')
  await page.getByRole('button', { name: 'Annuler', exact: true }).first().click()
  await page.waitForSelector('text=Suppression annulée')
  check('toast : « Annuler » déclenche l’action et ferme le toast', (await page.locator('text=Ticket #1628 placé dans la corbeille').count()) === 0)
  await page.getByRole('button', { name: 'Erreur', exact: true }).click()
  await page.waitForSelector('[role=alert] >> text=Impossible d’enregistrer')
  check('toast : l’erreur apparaît dans la zone « alert »', true)
  const toastBg = await page.locator('[role=alert] >> text=Impossible d’enregistrer').evaluate((e) => getComputedStyle(e.closest('div[class*="rounded-field"]')).backgroundColor)
  check('toast : fond d’erreur #B4232A', toastBg === 'rgb(180, 35, 42)', toastBg)
  await page.screenshot({ type: 'jpeg', quality: 70, path: OUT + '/toasts.jpg' })
  const closeBtn = page.getByRole('button', { name: 'Fermer la notification' }).first()
  await closeBtn.click()
  for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'Information' }).click()
  const count = await page.locator('.animate-toast-in').count()
  check('toast : au plus 4 toasts visibles à la fois', count <= 4, String(count))
  // durée : un toast simple disparaît seul
  await page.waitForTimeout(5600)
  check('toast : les toasts disparaissent seuls après 5 s', (await page.locator('.animate-toast-in').count()) === 0, String(await page.locator('.animate-toast-in').count()))
  // pause au survol
  await page.getByRole('button', { name: 'Succès simple' }).click()
  const t = page.locator('[role=status] >> text=Modifications enregistrées.')
  await t.hover(); await page.waitForTimeout(5600)
  check('toast : le minuteur s’arrête quand la souris est dessus', await t.isVisible())
  await page.mouse.move(5, 5); await page.waitForTimeout(5600)
  check('toast : il disparaît quand la souris part', !(await t.isVisible().catch(() => false)))

  /* ---------- MENU DE CHOIX (statut) ---------- */
  const statusBtn = page.getByRole('button', { name: /En cours/ }).first()
  await statusBtn.click()
  const radio = page.getByRole('menuitemradio', { name: 'En cours' })
  check('statut : le focus arrive sur le choix actuel', (await activeLabel(page)).startsWith('En cours'), await activeLabel(page))
  check('statut : aria-checked=true sur le choix actuel', (await radio.getAttribute('aria-checked')) === 'true')
  await page.getByRole('menuitemradio', { name: 'Bloqué' }).click()
  await page.waitForSelector('text=Statut changé : Bloqué.')
  check('statut : le bouton affiche le nouveau statut', (await page.getByRole('button', { name: /Bloqué/ }).first().isVisible()))

  /* ---------- POPOVER ---------- */
  const popBtn = page.getByRole('button', { name: 'Saisir du temps' }).first()
  await popBtn.click()
  const pop = page.getByRole('dialog', { name: 'Saisir du temps' })
  check('popover : s’ouvre', await pop.isVisible())
  check('popover : le focus entre dans le premier champ', (await page.evaluate(() => document.activeElement && document.activeElement.tagName)) === 'INPUT')
  await page.keyboard.press('Escape')
  check('popover : Échap ferme', !(await pop.isVisible().catch(() => false)))
  check('popover : le focus revient au bouton d’ancrage', (await activeLabel(page)).startsWith('Saisir du temps'), await activeLabel(page))
  await popBtn.click(); await page.mouse.click(5, 300)
  check('popover : un clic en dehors ferme', !(await pop.isVisible().catch(() => false)))
  await popBtn.click(); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab')
  check('popover : Tab au-delà du dernier champ ferme', !(await pop.isVisible().catch(() => false)))

  /* ---------- PANNEAU LATÉRAL ---------- */
  const drawerBtn = page.getByRole('button', { name: 'Ouvrir le panneau' })
  await drawerBtn.click()
  const drawer = page.getByRole('dialog', { name: 'Ajouter une ligne' })
  check('panneau : s’ouvre', await drawer.isVisible())
  const box = await drawer.boundingBox()
  check('panneau : 560 px de large à droite, toute la hauteur', Math.round(box.width) === 560 && Math.round(box.height) === 900 && Math.round(box.x + box.width) === 1440, JSON.stringify(box))
  check('panneau : le champ « Libellé » a le focus', (await page.evaluate(() => document.activeElement.id && document.querySelector('label[for="' + document.activeElement.id + '"]').textContent)) === 'Libellé')
  check('panneau : la page derrière ne défile plus', (await page.evaluate(() => document.body.style.overflow)) === 'hidden')
  let inside = true
  for (let i = 0; i < 25; i++) { await page.keyboard.press('Tab'); inside = inside && (await page.evaluate(() => !!document.activeElement.closest('[role=dialog]'))) }
  check('panneau : 25 fois Tab, le focus reste dans le panneau', inside)
  await page.keyboard.press('Shift+Tab'); check('panneau : Maj+Tab reste dans le panneau', await page.evaluate(() => !!document.activeElement.closest('[role=dialog]')))
  const footerVisible = await drawer.getByRole('button', { name: 'Ajouter la ligne' }).isVisible()
  check('panneau : le pied de page reste visible (le contenu défile)', footerVisible)
  const axeDrawer = await new AxeBuilder({ page }).analyze()
  check('panneau ouvert : axe sans erreur critique ou sérieuse', axeDrawer.violations.filter((v) => ['critical', 'serious'].includes(v.impact)).length === 0, axeDrawer.violations.map((v) => v.id).join(','))
  await page.screenshot({ type: 'jpeg', quality: 70, path: OUT + '/panneau-ordinateur.jpg' })
  await page.keyboard.press('Escape')
  check('panneau : Échap ferme', !(await drawer.isVisible().catch(() => false)))
  check('panneau : le focus revient au bouton d’origine', (await activeLabel(page)) === 'Ouvrir le panneau', await activeLabel(page))
  check('panneau : la page défile de nouveau', (await page.evaluate(() => document.body.style.overflow)) !== 'hidden')

  /* ---------- MENU DANS UNE FENÊTRE ---------- */
  await page.getByRole('button', { name: 'Ouvrir la fenêtre test' }).click()
  const inModal = page.getByRole('button', { name: 'Menu dans la fenêtre' })
  await inModal.click(); await page.keyboard.press('Escape')
  check('menu dans une fenêtre : Échap ferme le menu SEUL (la fenêtre reste ouverte)', await page.getByRole('dialog', { name: 'Fenêtre test' }).isVisible())
  const z = await (async () => { await inModal.click(); const v = await page.getByRole('menu').isVisible(); await page.keyboard.press('Escape'); return v })()
  check('menu dans une fenêtre : le menu s’affiche au-dessus de la fenêtre', z)
  await page.keyboard.press('Escape')
  check('menu dans une fenêtre : un second Échap ferme la fenêtre', !(await page.getByRole('dialog', { name: 'Fenêtre test' }).isVisible().catch(() => false)))

  /* ---------- POSITION : bas de page, bord droit ---------- */
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  const low = page.getByRole('button', { name: 'Menu en bas à droite' })
  await low.click()
  const lowMenu = page.getByRole('menu', { name: 'Menu en bas à droite' })
  const mb = await lowMenu.boundingBox(); const tb = await low.boundingBox()
  check('position : le menu en bas de l’écran s’ouvre vers le haut', mb.y + mb.height <= tb.y + 1, JSON.stringify({ mb, tb }))
  check('position : le menu reste dans l’écran', mb.x >= 0 && mb.x + mb.width <= 1440 && mb.y >= 0, JSON.stringify(mb))
  await page.keyboard.press('Escape')

  /* ---------- TAILLES D'ÉCRAN ---------- */
  for (const [name, w, h] of [['ordinateur', 1440, 900], ['tablette', 768, 1024], ['mobile', 375, 740]]) {
    await page.setViewportSize({ width: w, height: h })
    await page.evaluate(() => window.scrollTo(0, 0))
    check(`${name} : aucun débordement horizontal`, !(await overflowX(page)))
    await page.screenshot({ type: 'jpeg', quality: 70, path: `${OUT}/page-${name}.jpg`, fullPage: true })
    await drawerBtn.click()
    const b = await page.getByRole('dialog', { name: 'Ajouter une ligne' }).boundingBox()
    check(`${name} : le panneau tient dans l’écran`, b.x >= 0 && b.x + b.width <= w + 1 && Math.round(b.height) === h, JSON.stringify(b))
    await page.screenshot({ type: 'jpeg', quality: 70, path: `${OUT}/panneau-${name}.jpg` })
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Succès avec « Annuler »' }).click()
    const tb2 = await page.locator('[role=status] >> text=Ticket #1628 placé dans la corbeille').last().evaluate((e) => { const r = e.closest('div[class*="rounded-field"]').getBoundingClientRect(); return { l: r.left, r: r.right, b: r.bottom } })
    check(`${name} : le toast tient dans l’écran`, tb2.l >= 0 && tb2.r <= w + 1 && tb2.b <= h, JSON.stringify(tb2))
    await page.screenshot({ type: 'jpeg', quality: 70, path: `${OUT}/toast-${name}.jpg` })
    await page.getByRole('button', { name: 'Fermer la notification' }).first().click()
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  const axeAll = await new AxeBuilder({ page }).analyze()
  check('page entière : axe sans erreur critique ou sérieuse', axeAll.violations.filter((v) => ['critical', 'serious'].includes(v.impact)).length === 0, axeAll.violations.map((v) => v.id + ':' + v.nodes.map((n) => n.target).join(';')).join(' / '))
  check('console : aucune erreur JavaScript', errors.length === 0, errors.join(' | ').slice(0, 300))


  /* ---------- TOASTS PENDANT UNE FENÊTRE OU UN PANNEAU ---------- */
  for (const [name, w, h] of [['ordinateur', 1440, 900], ['tablette', 768, 1024], ['mobile', 375, 740]]) {
    const page = await (await browser.newContext({ viewport: { width: w, height: h } })).newPage()
    await page.goto(URL); await page.waitForSelector('text=Toasts')
    // 1. panneau ouvert + erreur : le toast ne doit couvrir ni le pied de page, ni les boutons
    await page.getByRole('button', { name: 'Ouvrir le panneau' }).click()
    await page.evaluate(() => window.__toast.error('Impossible d’enregistrer cette ligne. Réessayez dans un instant.'))
    const toast = page.locator('[role=alert] >> text=Impossible d’enregistrer cette ligne').locator('xpath=ancestor::div[contains(@class,"rounded-field")][1]')
    await toast.waitFor()
    const tb = await toast.boundingBox()
    const drawer = page.getByRole('dialog', { name: 'Ajouter une ligne' })
    for (const label of ['Annuler', 'Ajouter la ligne']) {
      const bb = await drawer.getByRole('button', { name: label }).boundingBox()
      check(`${name} : le toast ne cache pas « ${label} »`, !inter(tb, bb), JSON.stringify({ tb, bb }))
    }
    check(`${name} : le toast est entièrement dans l’écran`, tb.x >= 0 && tb.x + tb.width <= w + 1 && tb.y >= 0 && tb.y + tb.height <= h, JSON.stringify(tb))
    if (w >= 1056) { const d = await drawer.boundingBox(); check(`${name} : le toast est à gauche du panneau`, tb.x + tb.width <= d.x, JSON.stringify({ tb, d })) }
    await page.screenshot({ type: 'jpeg', quality: 70, path: `${OUT}/toast-panneau-${name}.jpg` })
    await page.keyboard.press('Escape')
    await page.waitForTimeout(100)
    check(`${name} : l’attribut est retiré à la fermeture`, (await page.evaluate(() => document.body.getAttribute('data-dialog-open'))) === null)
    // 2. sans fenêtre : toast en bas
    await page.evaluate(() => window.__toast.success('Ligne ajoutée.'))
    const t2 = await page.locator('[role=status] >> text=Ligne ajoutée.').locator('xpath=ancestor::div[contains(@class,"rounded-field")][1]').boundingBox()
    check(`${name} : sans fenêtre ouverte, le toast est en bas`, t2.y > h / 2, JSON.stringify(t2))
    // 3. fenêtre modale ouverte : toast en haut
    await page.getByRole('button', { name: 'Ouvrir la fenêtre test' }).click()
    await page.evaluate(() => window.__toast.info('Information pendant une fenêtre.'))
    const t3 = await page.locator('[role=status] >> text=Information pendant une fenêtre.').locator('xpath=ancestor::div[contains(@class,"rounded-field")][1]').boundingBox()
    check(`${name} : avec une fenêtre modale ouverte, le toast est en haut`, t3.y < 100, JSON.stringify(t3))
    await page.close()
  }

  await browser.close()
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} vérifications réussies`)
  exitCode = failed.length ? 1 : 0
} finally {
  stop()
}
process.exit(exitCode)
