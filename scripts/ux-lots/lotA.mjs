// Lot A — liste des tickets : vues, tri, pagination, modification sur place, actions groupées.
import { chromium, startVite, login, reporter, axeBad, noOverflow, sql, ROOT } from './lib.mjs'
const { base, server } = await startVite(ROOT, 5197)
const { check, done } = reporter()
const browser = await chromium.launch()
const out = process.env.UX_CAPTURES ?? ''
let snapshot = []
try {
  const { ctx, page, errors } = await login(browser, base, 'demo.karim@kwark.education')
  const rowsOf = () => page.locator('tbody tr')
  await page.goto(base + '/tickets'); await page.getByRole('navigation', { name: 'Vues' }).waitFor({ timeout: 20000 }); await page.waitForTimeout(800)
  snapshot = await sql(`select id, status, priority, assignee_id from public.tickets`)
  const views = await page.getByRole('navigation', { name: 'Vues' }).getByRole('button').allInnerTexts()
  console.log('   vues :', JSON.stringify(views.map((v) => v.replace(/\n/g, ' '))))
  check('6 vues prêtes avec un compteur chacune', views.length >= 6 && views.every((v) => /\d+$/.test(v.trim())), JSON.stringify(views))
  check('la vue « Tous » est active au départ', (await page.getByRole('button', { name: /^Tous/ }).getAttribute('aria-pressed')) === 'true')
  const total = Number((await page.locator('h1 + p').innerText()).match(/(\d+)/)[1])
  const tousCount = Number((await page.getByRole('button', { name: /^Tous/ }).innerText()).match(/(\d+)$/)[1])
  check('le compteur « Tous » = nombre de tickets affichés', total === tousCount, `${total} vs ${tousCount}`)
  // Vue « Bloqués »
  const blockedCount = Number((await page.getByRole('button', { name: /^Bloqués/ }).innerText()).match(/(\d+)$/)[1])
  await page.getByRole('button', { name: /^Bloqués/ }).click(); await page.waitForTimeout(500)
  const afterBlocked = Number((await page.locator('h1 + p').innerText()).match(/(\d+)/)[1])
  check('vue « Bloqués » : l’adresse change et le total = compteur', page.url().includes('statut=bloque') && afterBlocked === blockedCount, `${page.url()} ${afterBlocked}/${blockedCount}`)
  await page.reload(); await page.getByRole('navigation', { name: 'Vues' }).waitFor(); await page.waitForTimeout(600)
  check('rechargement : le filtre est conservé (dans l’adresse)', (await page.getByRole('button', { name: /^Bloqués/ }).getAttribute('aria-pressed')) === 'true')
  await page.goBack().catch(() => {})
  await page.goto(base + '/tickets'); await page.getByRole('navigation', { name: 'Vues' }).waitFor(); await page.waitForTimeout(600)
  // Tri
  const firstTitles = async () => (await page.locator('tbody tr td:nth-child(3) a').allInnerTexts()).slice(0, 8)
  await page.getByRole('button', { name: 'Trier par titre' }).click(); await page.waitForTimeout(300)
  let t = await firstTitles()
  const sorted = [...t].sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }))
  check('tri par titre croissant (aria-sort + ordre)', (await page.locator('th[aria-sort="ascending"]').count()) === 1 && JSON.stringify(t) === JSON.stringify(sorted) && page.url().includes('tri=titre'), JSON.stringify(t))
  await page.getByRole('button', { name: 'Trier par titre' }).click(); await page.waitForTimeout(300)
  check('second clic : tri décroissant', (await page.locator('th[aria-sort="descending"]').count()) === 1)
  await page.getByRole('button', { name: 'Trier par priorité' }).click(); await page.waitForTimeout(300)
  const prios = (await page.locator('tbody tr td:nth-child(4)').allInnerTexts()).slice(0, 6).map((x) => x.trim())
  check('tri par priorité : Urgente d’abord', prios[0] === 'Urgente', JSON.stringify(prios))
  // Pagination
  await page.goto(base + '/tickets'); await page.getByRole('navigation', { name: 'Vues' }).waitFor(); await page.waitForTimeout(600)
  const nRows = await rowsOf().count()
  const hasPager = (await page.getByRole('navigation', { name: 'Pagination' }).count()) === 1
  check('pagination : 25 lignes par page quand il y a plus de 25 tickets', total > 25 ? nRows === 25 && hasPager : nRows === total, `${nRows}/${total}`)
  if (total > 25) {
    await page.getByRole('button', { name: /Suivant/ }).click(); await page.waitForTimeout(400)
    check('page suivante : adresse ?page=2 et lignes différentes', page.url().includes('page=2') && (await rowsOf().count()) === Math.min(25, total - 25))
    await page.getByRole('button', { name: /Précédent/ }).click(); await page.waitForTimeout(300)
  }
  // Titre jamais tronqué
  const trunc = await page.evaluate(() => [...document.querySelectorAll('tbody tr td:nth-child(3) a')].filter((a) => getComputedStyle(a).textOverflow === 'ellipsis' || a.scrollWidth > a.clientWidth + 1).length)
  check('aucun titre tronqué (pas de « … »)', trunc === 0, String(trunc))
  // Modification sur place : statut
  await page.goto(base + '/tickets?statut=a_faire'); await page.getByRole('navigation', { name: 'Vues' }).waitFor(); await page.waitForTimeout(600)
  const row = rowsOf().first(); const num = (await row.locator('td:nth-child(2)').innerText()).replace('#', '').trim()
  await row.getByRole('button', { name: /^Statut du ticket n° \d+ : À faire/ }).click()
  await page.getByRole('menuitemradio', { name: 'En cours' }).click()
  await page.getByText(new RegExp(`Ticket n° ${num} : « En cours »`)).first().waitFor({ timeout: 8000 })
  const dbStatus = (await sql(`select status from public.tickets where ticket_number=${num}`))[0].status
  check('statut modifié sur place : toast + enregistré en base', dbStatus === 'en_cours', dbStatus)
  await page.getByRole('button', { name: 'Annuler' }).last().click(); await page.waitForTimeout(1200)
  check('« Annuler » remet le statut d’origine', (await sql(`select status from public.tickets where ticket_number=${num}`))[0].status === 'a_faire')
  // « + M'assigner »
  await page.goto(base + '/tickets?assigne=aucun'); await page.getByRole('navigation', { name: 'Vues' }).waitFor(); await page.waitForTimeout(600)
  const unRows = await rowsOf().count()
  if (unRows > 0) {
    const r2 = rowsOf().first(); const n2 = (await r2.locator('td:nth-child(2)').innerText()).replace('#', '').trim()
    await r2.getByRole('button', { name: /^M’assigner le ticket/ }).click()
    await page.getByText(new RegExp(`Ticket n° ${n2} assigné à vous`)).first().waitFor({ timeout: 8000 })
    const a = (await sql(`select assignee_id from public.tickets where ticket_number=${n2}`))[0].assignee_id
    check('« + M’assigner » : le ticket m’est assigné en base', !!a)
    await page.getByRole('button', { name: 'Annuler' }).last().click(); await page.waitForTimeout(1200)
    check('« Annuler » retire l’assignation', (await sql(`select assignee_id from public.tickets where ticket_number=${n2}`))[0].assignee_id === null)
  } else check('(aucun ticket non assigné dans les données de démo)', true)
  // Actions groupées
  await page.goto(base + '/tickets?statut=a_faire'); await page.getByRole('navigation', { name: 'Vues' }).waitFor(); await page.waitForTimeout(600)
  await rowsOf().nth(0).getByRole('checkbox').check(); await rowsOf().nth(1).getByRole('checkbox').check()
  const bar = page.getByRole('region', { name: 'Actions groupées' })
  check('barre d’actions groupées : « 2 tickets sélectionnés »', (await bar.getByText('2 tickets sélectionnés').count()) === 1)
  const n0 = (await rowsOf().nth(0).locator('td:nth-child(2)').innerText()).replace('#', '').trim(); const n1 = (await rowsOf().nth(1).locator('td:nth-child(2)').innerText()).replace('#', '').trim()
  const before = await sql(`select ticket_number, priority from public.tickets where ticket_number in (${n0},${n1}) order by ticket_number`)
  await bar.getByRole('button', { name: 'Priorité' }).click(); await page.getByRole('menuitem', { name: 'Urgente' }).click()
  await page.getByText(/2 tickets : priorité « Urgente »/).first().waitFor({ timeout: 8000 })
  const mid = await sql(`select priority from public.tickets where ticket_number in (${n0},${n1})`)
  check('priorité groupée appliquée aux 2 tickets', mid.every((x) => x.priority === 'urgente'))
  await page.getByRole('button', { name: 'Annuler' }).last().click(); await page.waitForTimeout(1500)
  const after = await sql(`select ticket_number, priority from public.tickets where ticket_number in (${n0},${n1}) order by ticket_number`)
  check('« Annuler » restaure les priorités d’origine', JSON.stringify(before) === JSON.stringify(after), JSON.stringify(after))
  // Menu ⋯ (ordre, clavier, focus)
  await page.goto(base + '/tickets'); await page.getByRole('navigation', { name: 'Vues' }).waitFor(); await page.waitForTimeout(600)
  const more = rowsOf().first().getByRole('button', { name: /^Actions du ticket/ })
  await more.focus(); await page.keyboard.press('Enter')
  const items = await page.getByRole('menuitem').allInnerTexts()
  check('menu « ⋯ » : Ouvrir, Copier le lien, puis assignation', items[0]?.trim() === 'Ouvrir' && items[1]?.trim() === 'Copier le lien' && /assign/i.test(items[2] ?? ''), JSON.stringify(items))
  await page.keyboard.press('Escape'); await page.waitForTimeout(200)
  check('Échap ferme le menu et le focus revient sur « ⋯ »', await more.evaluate((el) => el === document.activeElement))
  // Vue personnelle
  await page.goto(base + '/tickets?statut=en_cours&priorite=haute'); await page.getByRole('navigation', { name: 'Vues' }).waitFor(); await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Enregistrer cette vue' }).click()
  await page.getByLabel('Nom de la vue').fill('Mes hautes en cours'); await page.getByRole('button', { name: 'Enregistrer', exact: true }).click()
  await page.getByRole('button', { name: /^Mes hautes en cours/ }).waitFor()
  await page.reload(); await page.getByRole('navigation', { name: 'Vues' }).waitFor()
  check('vue personnelle enregistrée, avec compteur, et conservée au rechargement', (await page.getByRole('button', { name: /^Mes hautes en cours\s*\d+$/ }).count()) === 1)
  await page.getByRole('button', { name: 'Supprimer la vue « Mes hautes en cours »' }).click()
  check('vue personnelle supprimable', (await page.getByRole('button', { name: /^Mes hautes en cours/ }).count()) === 0)
  // États
  await page.goto(base + '/tickets?q=zzzzzzzzzz'); await page.getByText('Aucun ticket ne correspond').waitFor({ timeout: 10000 })
  check('état vide : « Aucun ticket ne correspond » + bouton', (await page.getByRole('button', { name: 'Réinitialiser les filtres' }).count()) === 1)
  await page.route('**/rest/v1/tickets*', (r) => r.abort()); await page.goto(base + '/tickets')
  await page.getByRole('button', { name: 'Réessayer' }).waitFor({ timeout: 10000 }); check('erreur réseau : message + « Réessayer »', true)
  await page.unroute('**/rest/v1/tickets*')
  await page.goto(base + '/tickets'); await page.getByRole('navigation', { name: 'Vues' }).waitFor(); await page.waitForTimeout(500)
  const bad = await axeBad(page); check('axe : 0 violation critique/sérieuse', bad.length === 0, bad.map((v) => v.id + ':' + v.nodes.length).join(','))
  if (out) await page.screenshot({ path: out + 'lotA-1440.png', fullPage: true })
  check('aucune erreur JavaScript', errors.length === 0, errors.join('|'))
  await ctx.close()
  for (const [label, size] of [['tablette', { width: 768, height: 900 }], ['mobile', { width: 375, height: 800 }]]) {
    const s = await login(browser, base, 'demo.karim@kwark.education', size)
    await s.page.goto(base + '/tickets'); await s.page.getByRole('navigation', { name: 'Vues' }).waitFor(); await s.page.waitForTimeout(600)
    check(`${label} : pas de débordement horizontal de la page (le tableau défile dans sa carte)`, await noOverflow(s.page))
    if (out) await s.page.screenshot({ path: out + `lotA-${label}.png` }); await s.ctx.close()
  }
} catch (e) { console.log('ERREUR', e.message); check('exécution du test', false, e.message) }
finally {
  // Remet les tickets de démo dans leur état d'origine, quoi qu'il arrive.
  if (snapshot.length) await sql(snapshot.map((t) => `update public.tickets set status='${t.status}', priority='${t.priority}', assignee_id=${t.assignee_id ? `'${t.assignee_id}'` : 'null'} where id='${t.id}' and (status<>'${t.status}' or priority<>'${t.priority}' or assignee_id is distinct from ${t.assignee_id ? `'${t.assignee_id}'::uuid` : 'null'});`).join('\n'))
}
await browser.close(); server.kill()
process.exit(done() ? 0 : 1)
