// V2, lot 3 — mentions dans les notes internes, pièces jointes, notifications, droits du demandeur.
import { chromium, startVite, login, reporter, axeBad, noOverflow, sql, ROOT } from './lib.mjs'
const { base, server } = await startVite(ROOT, 5209)
const { check, done } = reporter()
const browser = await chromium.launch()
const out = process.env.UX_CAPTURES ?? ''
const API = `https://${process.env.SUPABASE_PROJECT_REF}.supabase.co`
const tickets = []
const sessions = []
let pid = null, leaId = null
const wait = (page, ms = 1300) => page.waitForTimeout(ms)
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC', 'base64')
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF')
const png = (name) => ({ name, mimeType: 'image/png', buffer: PNG })
const pdf = (name) => ({ name, mimeType: 'application/pdf', buffer: PDF })
try {
  const people = await sql(`select id, email, full_name from public.profiles where email in ('demo.karim@kwark.education','demo.lea@kwark.education','demo.hugo@kwark.education')`)
  const who = (n) => people.find((p) => p.email.startsWith(`demo.${n}`))
  const [karim, lea, hugo] = ['karim', 'lea', 'hugo'].map(who)
  // GoodGrades : Karim seul. Léa y est ajoutée le temps du test.
  ;[{ id: pid }] = await sql(`select p.id from public.projects p join public.profiles u on u.id = p.created_by where u.email like 'demo.%@kwark.education' and p.name = 'GoodGrades' limit 1`)
  await sql(`insert into public.project_members (project_id, user_id) values ('${pid}', '${lea.id}') on conflict do nothing`); leaId = lea.id
  const [t] = await sql(`insert into public.tickets (project_id, title, status, priority, source, assignee_id) values ('${pid}', 'ZZ m Pièces et mentions', 'a_faire', 'normale', 'interne', '${lea.id}') returning id, ticket_number as n`)
  const [d] = await sql(`insert into public.tickets (project_id, title, status, priority, source, requester_id, requester_name, requester_email) values ('${pid}', 'ZZ m Demande', 'a_faire', 'normale', 'helpdesk', '${hugo.id}', 'Hugo', '${hugo.email}') returning id, ticket_number as n`)
  tickets.push(t.id, d.id)
  const rows = (id) => sql(`select a.kind, a.name, a.size_bytes, a.mime_type, a.comment_id, a.storage_path, a.author_id from public.ticket_attachments a where ticket_id='${id}' order by created_at`)

  const k = await login(browser, base, karim.email); sessions.push(k)
  const { page } = k
  const main = page.locator('main')
  const zone = main.locator('section, div').filter({ has: page.getByRole('heading', { name: /^Pièces jointes/ }) }).last()
  const shot = async (p, name) => { if (out) await p.screenshot({ path: out + `lotM-${name}.png`, fullPage: true }) }

  // 1. Pièces jointes au ticket
  await page.goto(base + `/tickets/${t.n}`); await page.getByRole('heading', { name: 'Pièces jointes' }).waitFor({ timeout: 25000 }); await wait(page)
  check('bloc vide : « Aucune pièce jointe »', (await main.getByText('Aucune pièce jointe.').count()) === 1)
  await main.getByLabel('Choisir des fichiers à joindre au ticket').setInputFiles([png('capture bulletin é.png'), pdf('bulletin-3B.pdf')]); await wait(page, 3500)
  let list = await rows(t.id)
  check('deux fichiers ajoutés d’un coup (base : taille et type relus)', list.length === 2 && list.some((r) => r.mime_type === 'image/png' && Number(r.size_bytes) === PNG.length) && list.some((r) => r.mime_type === 'application/pdf'), JSON.stringify(list))
  check('titre « Pièces jointes · 2 »', (await page.getByRole('heading', { name: 'Pièces jointes · 2' }).count()) === 1)
  const img = main.locator('img').first()
  check('la miniature de l’image s’affiche vraiment', await img.evaluate((e) => e.complete && e.naturalWidth === 10).catch(() => false))
  const href = await main.getByRole('link', { name: /bulletin-3B\.pdf/ }).getAttribute('href')
  const got = await fetch(href)
  check('le lien ouvre le fichier (adresse signée)', got.ok && (await got.arrayBuffer()).byteLength === PDF.length, String(got.status))
  const bare = await fetch(`${API}/storage/v1/object/public/ticket-attachments/${list[0].storage_path}`)
  check('sans adresse signée : refusé', !bare.ok, String(bare.status))
  await main.getByLabel('Choisir des fichiers à joindre au ticket').setInputFiles([{ name: 'dessin.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') }, { name: 'gros.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(10 * 1024 * 1024 + 1) }]); await wait(page, 800)
  check('SVG et fichier de plus de 10 Mo : refus expliqués', (await main.getByText(/dessin\.svg.*n’est pas accepté/).count()) === 1 && (await main.getByText(/gros\.pdf.*trop lourd/).count()) === 1 && (await rows(t.id)).length === 2)
  // Glisser-déposer
  const data = await page.evaluateHandle((b) => { const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], 'glisse.png', { type: 'image/png' })); return dt }, PNG.toString('base64'))
  await main.locator('[data-zone-depot]').dispatchEvent('drop', { dataTransfer: data }); await wait(page, 2500)
  check('glisser-déposer un fichier', (await rows(t.id)).some((r) => r.name === 'glisse.png'))
  // Lien
  await main.getByRole('button', { name: 'Ajouter un lien' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Adresse du lien').fill('javascript:alert(1)'); await dialog.getByRole('button', { name: 'Ajouter le lien' }).click()
  check('adresse dangereuse refusée', (await dialog.getByText(/adresse web complète/).count()) === 1)
  await dialog.getByLabel('Adresse du lien').fill('exemple.fr/spec'); await dialog.getByLabel('Nom affiché (facultatif)').fill('Spécification export')
  check('fenêtre « Ajouter un lien » : axe sans défaut', (await axeBad(page)).length === 0)
  await dialog.getByRole('button', { name: 'Ajouter le lien' }).click(); await wait(page, 1500)
  check('lien ajouté, « https:// » complété', (await main.getByRole('link', { name: /Spécification export/ }).getAttribute('href')) === 'https://exemple.fr/spec')
  check('assignée prévenue une seule fois', (await sql(`select count(*)::int c from public.notifications where user_id='${lea.id}' and ticket_id='${t.id}' and type='piece_jointe'`))[0].c === 1)

  // 2. Mentions
  const area = page.getByLabel('Note interne', { exact: true })
  const first = lea.full_name.split(' ')[0]
  await area.click(); await area.pressSequentially('Corrigé, @' + first.slice(0, 2).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), { delay: 30 }); await wait(page, 400)
  const box = page.getByRole('listbox', { name: 'Personnes à mentionner' })
  check('« @le » propose Léa (accents ignorés)', (await box.getByRole('option').filter({ hasText: lea.full_name }).count()) === 1, await box.innerText().catch(() => 'pas de liste'))
  check('jamais un collaborateur dans la liste', (await box.getByText('Collaborateur').count()) === 0)
  await shot(page, 'mention')
  check('liste ouverte : axe sans défaut', (await axeBad(page)).length === 0, JSON.stringify((await axeBad(page)).map((v) => v.id)))
  await page.keyboard.press('Escape'); await wait(page, 200)
  check('Échap ferme la liste sans perdre le texte', (await box.count()) === 0 && (await area.inputValue()).startsWith('Corrigé, @'))
  await area.fill(''); await area.pressSequentially('Corrigé, @' + first.slice(0, 2), { delay: 30 }); await wait(page, 300)
  while (!(await box.getByRole('option', { selected: true }).innerText()).includes(lea.full_name)) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter'); await wait(page, 200)
  check('Entrée insère le nom et garde le curseur dans le champ', (await area.inputValue()) === `Corrigé, @${lea.full_name} ` && (await area.evaluate((e) => e === document.activeElement)))
  await page.keyboard.type('tu peux tester ?')
  await main.getByLabel('Choisir des fichiers à joindre au message').setInputFiles([png('preuve.png')]); await wait(page, 300)
  await main.getByRole('button', { name: 'Ajouter la note' }).click(); await wait(page, 3500)
  const [note] = await sql(`select id, visibility, body from public.ticket_comments where ticket_id='${t.id}'`)
  check('note interne enregistrée, champ vidé', note?.visibility === 'interne' && (await area.inputValue()) === '')
  check('mention enregistrée et mise en valeur', (await sql(`select count(*)::int c from public.comment_mentions where comment_id='${note.id}' and user_id='${lea.id}'`))[0].c === 1 && (await main.locator('[data-mention]').innerText()) === `@${lea.full_name}`)
  check('le fichier est rattaché à la note', (await rows(t.id)).some((r) => r.name === 'preuve.png' && r.comment_id === note.id) && (await main.getByRole('list', { name: 'Pièces jointes du commentaire' }).getByRole('link', { name: /preuve\.png/ }).count()) === 1)
  await main.getByRole('button', { name: 'Mentionner une personne' }).click(); await wait(page, 300)
  check('bouton « @ » : ouvre la liste', (await box.count()) === 1 && (await area.inputValue()) === '@')
  await area.fill('')
  check('fiche : axe sans défaut', (await axeBad(page)).length === 0, JSON.stringify((await axeBad(page)).map((v) => v.id)))
  await shot(page, 'fiche')

  // 3. Modifier la note retire la mention ; supprimer une pièce
  await main.getByRole('button', { name: 'Modifier mon commentaire' }).click()
  await page.getByLabel('Modifier le commentaire').fill('Corrigé, plus personne.'); await main.getByRole('button', { name: 'Enregistrer', exact: true }).click(); await wait(page, 1600)
  check('mention retirée du texte = retirée de la base', (await sql(`select count(*)::int c from public.comment_mentions where comment_id='${note.id}'`))[0].c === 0)
  await page.getByRole('button', { name: 'Supprimer la pièce jointe glisse.png' }).click(); await dialog.getByRole('button', { name: 'Supprimer' }).click(); await wait(page, 2500)
  const path = (await sql(`select count(*)::int c from storage.objects where bucket_id='ticket-attachments' and name like '${t.id}/%'`))[0].c
  check('supprimer une pièce supprime aussi son fichier', !(await rows(t.id)).some((r) => r.name === 'glisse.png') && path === 3, String(path))

  // 4. Léa : notification de mention, qui mène à la note
  const l = await login(browser, base, lea.email); sessions.push(l)
  await l.page.getByRole('button', { name: /Notifications/ }).first().click(); await wait(l.page, 700)
  const notif = l.page.getByText(new RegExp(`vous a mentionné.*#${t.n}`)).first()
  check('Léa reçoit « vous a mentionné(e) »', (await notif.count()) === 1)
  await notif.click(); await l.page.waitForURL(new RegExp(`/tickets/${t.n}#commentaire-`), { timeout: 10000 }).catch(() => {}); await wait(l.page, 2500)
  check('la notification mène droit à la note', l.page.url().endsWith(`#commentaire-${note.id}`) && await l.page.locator(`#commentaire-${note.id}`).isVisible() && await l.page.locator(`#commentaire-${note.id}`).evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight }))
  check('Léa ne peut pas supprimer la pièce de Karim', (await l.page.getByRole('button', { name: /Supprimer la pièce jointe/ }).count()) === 0)

  // 5. Demandeur : ses pièces, jamais celles d'une note interne
  await page.goto(base + `/tickets/${d.n}`); await page.getByRole('heading', { name: 'Pièces jointes' }).waitFor({ timeout: 20000 }); await wait(page)
  check('rappel à l’équipe : le demandeur voit les pièces', (await main.getByText(/Le demandeur voit ces pièces jointes/).count()) === 1)
  await area.fill('Note secrète'); await main.getByLabel('Choisir des fichiers à joindre au message').setInputFiles([pdf('secret.pdf')])
  await main.getByRole('button', { name: 'Ajouter la note' }).click(); await wait(page, 3000)
  await main.getByLabel('Choisir des fichiers à joindre au ticket').setInputFiles([pdf('procedure.pdf')]); await wait(page, 2500)
  await main.getByText('Réponse au demandeur (e-mail)').click(); await wait(page, 300)
  check('réponse par e-mail : pas de pièce jointe ni de mention', (await main.getByRole('button', { name: 'Joindre un fichier au message' }).count()) === 0 && (await main.getByRole('button', { name: 'Mentionner une personne' }).count()) === 0)
  const h = await login(browser, base, hugo.email); sessions.push(h)
  const hm = h.page.locator('main')
  await h.page.goto(base + `/mes-demandes/${d.n}`); await h.page.getByRole('heading', { name: /Pièces jointes/ }).waitFor({ timeout: 20000 }); await wait(h.page, 1800)
  check('le demandeur voit « procedure.pdf », jamais « secret.pdf »', (await hm.getByText('procedure.pdf').count()) === 1 && (await hm.getByText('secret.pdf').count()) === 0 && (await hm.getByText('Note secrète').count()) === 0)
  await hm.getByLabel('Choisir des fichiers à joindre au ticket').setInputFiles([png('photo-ecran.png')]); await wait(h.page, 2500)
  await hm.getByLabel('Votre réponse').fill('Voici la capture @' + lea.full_name); await hm.getByRole('button', { name: 'Envoyer' }).click(); await wait(h.page, 1500)
  check('le demandeur ajoute une pièce et un message public, sans mention', (await rows(d.id)).some((r) => r.name === 'photo-ecran.png' && r.author_id === hugo.id) && (await sql(`select count(*)::int c from public.comment_mentions m join public.ticket_comments c on c.id=m.comment_id where c.ticket_id='${d.id}'`))[0].c === 0)
  check('l’équipe est prévenue de l’ajout du demandeur', (await sql(`select count(*)::int c from public.notifications where ticket_id='${d.id}' and type='piece_jointe' and user_id in ('${karim.id}','${lea.id}')`))[0].c === 2)
  check('demandeur : axe sans défaut', (await axeBad(h.page)).length === 0)

  // 6. Préférence, tablette et mobile
  await page.goto(base + '/mon-profil'); const pref = page.getByLabel('Recevoir un e-mail quand on me mentionne dans une note'); await pref.waitFor({ timeout: 15000 })
  await pref.uncheck(); await page.getByRole('button', { name: 'Enregistrer mes préférences' }).click(); await wait(page, 1500)
  check('préférence « e-mail de mention » enregistrée', (await sql(`select notify_mention_email v from public.profiles where id='${karim.id}'`))[0].v === false)
  await sql(`update public.profiles set notify_mention_email = true where id='${karim.id}'`)
  for (const [name, w, hgt] of [['tablette', 820, 1100], ['mobile', 390, 844]]) {
    await page.setViewportSize({ width: w, height: hgt }); await page.goto(base + `/tickets/${t.n}`); await page.getByRole('heading', { name: /Pièces jointes/ }).waitFor({ timeout: 20000 }); await wait(page, 1500)
    check(`${name} : aucun débordement horizontal`, await noOverflow(page)); await shot(page, name)
  }
  check('aucune erreur JavaScript', sessions.every((s) => s.errors.length === 0), JSON.stringify(sessions.map((s) => s.errors)))
} catch (e) { check('test jusqu’au bout', false, e.stack ?? e.message) } finally {
  // Nettoyage : les lignes d'abord, puis les fichiers, par l'API Storage, avec le compte jetable qui les a déposés.
  try {
    if (leaId) await sql(`delete from public.project_members where project_id='${pid}' and user_id='${leaId}'`)
    if (tickets.length) {
      const ids = tickets.map((x) => `'${x}'`).join(',')
      const files = await sql(`select name, owner_id from storage.objects where bucket_id='ticket-attachments' and split_part(name,'/',1) in (${ids})`)
      await sql(`delete from public.email_logs where ticket_id in (${ids}); delete from public.tickets where id in (${ids})`)
      for (const s of sessions) {
        const auth = await s.page.evaluate(() => { const key = Object.keys(localStorage).find((x) => x.endsWith('-auth-token')); return key ? JSON.parse(localStorage.getItem(key)) : null })
        const mine = files.filter((f) => f.owner_id === auth?.user?.id).map((f) => f.name)
        if (mine.length) await fetch(`${API}/storage/v1/object/ticket-attachments`, { method: 'DELETE', headers: { Authorization: `Bearer ${auth.access_token}`, apikey: process.env.VITE_SUPABASE_ANON_KEY ?? auth.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: mine }) })
      }
      const [{ c }] = await sql(`select count(*)::int c from storage.objects where bucket_id='ticket-attachments' and split_part(name,'/',1) in (${ids})`)
      check('nettoyage : plus aucun fichier de test', c === 0, String(c))
    }
  } catch (e) { check('nettoyage', false, e.message) }
  await browser.close(); server.kill()
}
process.exit(done() ? 0 : 1)
