// Lot F — « Mon profil » : identité, préférences (objectif d'heures, e-mails, page d'arrivée), sécurité, avatar coloré, « Profil incomplet ».
// Comptes jetables zz.profil / zz.admin (supprimés à la fin) : on ne change jamais le mot de passe des comptes de démonstration.
import crypto from 'node:crypto'
import { chromium, startVite, login, reporter, axeBad, noOverflow, sql, PW, ROOT, pickOption } from './lib.mjs'
const { base, server } = await startVite(ROOT, 5199)
const { check, done } = reporter()
const browser = await chromium.launch()
const OLD = crypto.randomBytes(9).toString('base64url') + 'aA1', NEW = crypto.randomBytes(9).toString('base64url') + 'bB2'
const EMAILS = ['zz.profil@kwark.education', 'zz.admin@kwark.education']
const mkUser = (email, name, role, pw) => sql(`
  with u as (select gen_random_uuid() as id)
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token)
  select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '${email}', extensions.crypt('${pw}', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{"full_name":"${name}"}'::jsonb, now(), now(), '', '', '', '', '', '', '', '' from u;
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at, last_sign_in_at)
  select gen_random_uuid(), id, id, 'email', jsonb_build_object('sub', id, 'email', email, 'email_verified', true), now(), now(), now() from auth.users where email = '${email}';
  update public.profiles set role = '${role}' where email = '${email}';`)
const loginAs = async (email, pw, size = { width: 1440, height: 900 }) => {
  const ctx = await browser.newContext({ viewport: size, locale: 'fr-FR' }); const page = await ctx.newPage()
  const errors = []; page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(base + '/connexion'); await page.getByLabel('Adresse e-mail').fill(email); await page.getByLabel('Mot de passe').fill(pw)
  await page.getByRole('button', { name: 'Se connecter' }).click(); await page.waitForURL((u) => !u.pathname.startsWith('/connexion'), { timeout: 20000 })
  return { ctx, page, errors }
}
const row = async () => (await sql(`select first_name, last_name, full_name, job_title, weekly_target_minutes, notify_assignment_email, notify_reminder_email, landing_page from public.profiles where email = '${EMAILS[0]}'`))[0]
const clean = () => sql(`delete from auth.users where email in ('${EMAILS.join("','")}')`)
try {
  await clean()
  await mkUser(EMAILS[0], 'Zoé Profil', 'membre', OLD)
  await mkUser(EMAILS[1], 'Ada Admin', 'super_admin', OLD)
  let { ctx, page, errors } = await loginAs(EMAILS[0], OLD)

  // 1. Ouverture depuis la carte utilisateur du menu
  await page.getByRole('link', { name: /ouvrir mon profil/ }).click(); await page.waitForURL(/\/mon-profil$/)
  await page.getByRole('heading', { level: 1, name: 'Mon profil' }).waitFor()
  check('la carte utilisateur du menu ouvre « Mon profil »', true)
  check('prénom et nom repris du compte (rempli à la création)', (await page.getByLabel('Prénom').inputValue()) === 'Zoé' && (await page.getByLabel('Nom', { exact: true }).inputValue()) === 'Profil')
  check('e-mail et rôle en lecture seule', (await page.getByLabel('E-mail', { exact: true }).isDisabled()) && (await page.getByLabel('Rôle', { exact: true }).isDisabled()))

  // 2. Identité : validation puis enregistrement (accents, texte long)
  await page.getByLabel('Prénom').fill(''); await page.getByLabel('Nom', { exact: true }).fill('')
  await page.getByRole('button', { name: 'Enregistrer mes informations' }).click()
  check('prénom et nom vides : message sous le champ', await page.getByText('Indiquez au moins votre prénom ou votre nom.').isVisible())
  await page.getByLabel('Prénom').fill('Élodie-Zoé'); await page.getByLabel('Nom', { exact: true }).fill('Châtelain')
  await page.getByLabel('Intitulé du poste').fill('Chargée de projet pédagogique et de coordination des équipes éditoriales Kwark Éducation ' + 'x'.repeat(40))
  await page.getByRole('button', { name: 'Enregistrer mes informations' }).click()
  await page.getByText('Votre profil a été mis à jour.').waitFor({ timeout: 10000 })
  let r = await row()
  check('identité enregistrée en base (nom complet recalculé)', r.first_name === 'Élodie-Zoé' && r.last_name === 'Châtelain' && r.full_name === 'Élodie-Zoé Châtelain', JSON.stringify(r))
  check('intitulé limité à 80 caractères', (r.job_title ?? '').length === 80 && (r.job_title ?? '').startsWith('Chargée de projet'), String((r.job_title ?? '').length))
  check('le menu affiche le nouveau nom sans recharger', (await page.getByRole('link', { name: /Élodie-Zoé Châtelain.*ouvrir mon profil/ }).count()) === 1)

  await page.getByLabel('Nom', { exact: true }).fill('')
  await page.getByRole('button', { name: 'Enregistrer mes informations' }).click()
  await page.getByText('Votre profil a été mis à jour.').waitFor({ timeout: 10000 })
  r = await row()
  check('un prénom seul est accepté (nom affiché = prénom)', r.full_name === 'Élodie-Zoé' && r.last_name === '', JSON.stringify(r))
  await page.getByLabel('Nom', { exact: true }).fill('Châtelain')
  await page.getByRole('button', { name: 'Enregistrer mes informations' }).click()
  await page.getByText('Votre profil a été mis à jour.').nth(0).waitFor({ timeout: 10000 })
  await page.waitForTimeout(800)

  // 3. Avatar : même couleur partout pour une même personne
  const bg = (loc) => loc.first().evaluate((el) => getComputedStyle(el).backgroundColor)
  const side = await bg(page.getByRole('link', { name: /ouvrir mon profil/ }).locator('span').first())
  const big = await bg(page.getByRole('img', { name: 'Élodie-Zoé Châtelain' }))
  check('avatar : même couleur dans le menu et sur la page', side === big && side !== 'rgba(0, 0, 0, 0)', `${side} / ${big}`)

  // 4. Préférences
  await page.getByLabel('Objectif d’heures par semaine').fill('1h07')
  await page.getByRole('button', { name: 'Enregistrer mes préférences' }).click()
  check('objectif : une durée qui n’est pas un multiple de 15 min est refusée', await page.getByText(/multiple de 15 minutes/).isVisible())
  await page.getByLabel('Objectif d’heures par semaine').fill('70')
  await page.getByRole('button', { name: 'Enregistrer mes préférences' }).click()
  check('objectif : plus de 60 h est refusé', await page.getByText(/Au maximum 60 heures/).isVisible())
  await page.getByLabel('Objectif d’heures par semaine').fill('0,5')
  await page.getByRole('button', { name: 'Enregistrer mes préférences' }).click()
  check('objectif : moins d’1 h est refusé', await page.getByText(/au moins 1 heure/).isVisible())
  await page.getByLabel('Objectif d’heures par semaine').fill('30')
  await page.getByLabel('Recevoir un e-mail quand un ticket m’est assigné').uncheck()
  await page.getByLabel('Recevoir un e-mail de rappel quand ma feuille de temps est incomplète').uncheck()
  await pickOption(page, 'Page d’arrivée après la connexion', 'Tickets')
  await page.getByRole('button', { name: 'Enregistrer mes préférences' }).click()
  await page.getByText('Vos préférences ont été enregistrées.').waitFor({ timeout: 10000 })
  r = await row()
  check('préférences enregistrées en base (30 h, e-mails coupés, page d’arrivée)', r.weekly_target_minutes === 1800 && r.notify_assignment_email === false && r.notify_reminder_email === false && r.landing_page === 'tickets', JSON.stringify(r))
  await page.goto(base + '/'); await page.waitForURL(/\/tickets$/, { timeout: 15000 })
  check('la page d’arrivée choisie est respectée (/ → /tickets)', true)
  await sql(`insert into public.time_entries (user_id, activity_label, work_date, duration_minutes) select id, 'Réunion de test', current_date, 60 from public.profiles where email = '${EMAILS[0]}'`)
  await page.goto(base + '/feuille-de-temps'); await page.getByText('Heures de la semaine').waitFor({ timeout: 20000 })
  check('la feuille de temps utilise mon objectif (« sur 30 h »)', (await page.getByRole('region', { name: 'Synthèse de la semaine' }).innerText()).includes('sur 30 h'))
  await page.goto(base + '/mon-travail'); await page.getByRole('progressbar').first().waitFor({ timeout: 20000 })
  check('« Mon travail » utilise mon objectif (30 h)', (await page.getByRole('progressbar').first().getAttribute('aria-valuemax')) === '30')

  // 5. Sécurité : validations puis changement réel de mot de passe
  await page.goto(base + '/mon-profil'); await page.getByRole('heading', { level: 1, name: 'Mon profil' }).waitFor()
  await page.getByLabel('Mot de passe actuel').fill('pas-le-bon-mdp'); await page.getByLabel('Nouveau mot de passe', { exact: true }).fill(NEW); await page.getByLabel('Confirmer le nouveau mot de passe').fill(NEW)
  await page.getByRole('button', { name: 'Changer le mot de passe' }).click()
  await page.getByText('Le mot de passe actuel est incorrect.').waitFor({ timeout: 10000 })
  check('mauvais mot de passe actuel : refusé, message sous le champ', true)
  await page.getByLabel('Mot de passe actuel').fill(OLD); await page.getByLabel('Nouveau mot de passe', { exact: true }).fill('court'); await page.getByLabel('Confirmer le nouveau mot de passe').fill('autre')
  await page.getByRole('button', { name: 'Changer le mot de passe' }).click()
  check('nouveau mot de passe trop court (< 8) : message', await page.getByText(/au moins 8 caractères/).isVisible())
  check('confirmation différente : message', await page.getByText('Les deux mots de passe ne sont pas identiques.').isVisible())
  await page.getByLabel('Nouveau mot de passe', { exact: true }).fill(NEW); await page.getByLabel('Confirmer le nouveau mot de passe').fill(NEW)
  await page.getByRole('button', { name: 'Changer le mot de passe' }).click()
  await page.getByText('Votre mot de passe a été changé.').waitFor({ timeout: 15000 })
  check('changement de mot de passe réussi, champs vidés', (await page.getByLabel('Mot de passe actuel').inputValue()) === '')
  const second = await loginAs(EMAILS[0], NEW)
  check('connexion possible avec le nouveau mot de passe', !second.page.url().includes('/connexion'))
  await second.ctx.close()

  // 6. Déconnexion de tous les appareils : fenêtre, Échap, focus, confirmation
  const trigger = page.getByRole('button', { name: 'Se déconnecter de tous les appareils' })
  await trigger.click(); await page.getByRole('dialog', { name: 'Se déconnecter partout ?' }).waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 5000 })
  check('Échap ferme la fenêtre et le focus revient sur le bouton', await trigger.evaluate((el) => el === document.activeElement))
  await trigger.click(); await page.getByRole('button', { name: 'Me déconnecter partout' }).click()
  await page.waitForURL(/\/connexion/, { timeout: 15000 })
  check('« Se déconnecter de tous les appareils » ramène à la connexion', true)
  check('aucune erreur JavaScript (parcours membre)', errors.length === 0, errors.join(' | '))
  await ctx.close()

  // 7. Accessibilité et tailles d'écran
  for (const [label, size] of [['ordinateur', { width: 1440, height: 900 }], ['tablette', { width: 768, height: 1024 }], ['mobile', { width: 375, height: 800 }]]) {
    const s = await loginAs(EMAILS[0], NEW, size)
    await s.page.goto(base + '/mon-profil'); await s.page.getByRole('heading', { level: 1, name: 'Mon profil' }).waitFor()
    check(`${label} : aucun débordement horizontal`, await noOverflow(s.page))
    const bad = await axeBad(s.page)
    check(`${label} : axe-core, aucune erreur critique ou sérieuse`, bad.length === 0, bad.map((v) => v.id).join(','))
    if (label === 'mobile') {
      await s.page.keyboard.press('Tab')
      check('mobile : le focus clavier est visible', await s.page.evaluate(() => { const e = document.activeElement; return !!e && e !== document.body && getComputedStyle(e).outlineStyle !== 'none' || !!e && getComputedStyle(e).boxShadow !== 'none' }))
    }
    await s.ctx.close()
  }

  // 8. Collaborateur : page ouverte, choix limités à son rôle
  const c = await login(browser, base, 'demo.hugo@kwark.education')
  await c.page.goto(base + '/mon-profil'); await c.page.getByRole('heading', { level: 1, name: 'Mon profil' }).waitFor()
  await c.page.getByLabel('Page d’arrivée après la connexion').click()
  const options = await c.page.getByRole('menuitemradio').allInnerTexts()
  await c.page.keyboard.press('Escape')
  check('collaborateur : « Tickets » et « Projets » absents des pages d’arrivée', !options.includes('Tickets') && !options.includes('Projets') && options.some((o) => /Helpdesk/.test(o)), options.join(' / '))
  check('collaborateur : objectif par défaut 35 h', (await c.page.getByLabel('Objectif d’heures par semaine').inputValue()) === '35')
  await c.ctx.close()

  // 9. Administration : « Profil incomplet »
  await sql(`update public.profiles set full_name = '' where email = '${EMAILS[0]}'`)
  const a = await loginAs(EMAILS[1], OLD)
  await a.page.goto(base + '/administration'); await a.page.getByText('zz.profil').first().waitFor({ timeout: 20000 })
  const line = a.page.getByRole('row').filter({ hasText: EMAILS[0] })
  check('administration : un compte sans nom affiche le début de l’e-mail + « Profil incomplet »', (await line.innerText()).includes('zz.profil') && (await line.getByText('Profil incomplet').count()) === 1)
  check('administration : le compte nommé n’a pas le badge', (await a.page.getByRole('row').filter({ hasText: EMAILS[1] }).getByText('Profil incomplet').count()) === 0)
  await a.ctx.close()
} catch (e) {
  check('le parcours s’est déroulé sans exception', false, e.message)
} finally {
  await clean().catch(() => {})
  const left = await sql(`select count(*)::int n from auth.users where email in ('${EMAILS.join("','")}')`).catch(() => [{ n: -1 }])
  check('comptes jetables supprimés', left[0].n === 0)
  await browser.close(); server.kill()
}
process.exit(done() ? 0 : 1)
