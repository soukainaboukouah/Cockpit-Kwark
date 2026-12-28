#!/usr/bin/env node
/*
 * Test UX/UI complet de KBoard, dans un vrai navigateur (Playwright + axe-core).
 *
 *   npm run test:ux
 *
 * Ce que le test fait :
 *  1. crée des comptes et des données de test (préfixe « ux. » / « UX »), via l'API de gestion Supabase ;
 *  2. lance l'application (Vite) et la parcourt avec chaque rôle : visiteur sans compte, collaborateur,
 *     membre, super admin ;
 *  3. contrôle trois tailles d'écran (1440, 768 et 375 px) : débordements, éléments hors écran, texte coupé,
 *     boutons qui se chevauchent ;
 *  4. lance axe-core (accessibilité) sur chaque page, teste le clavier, la saisie réelle de textes longs,
 *     les états (chargement, liste vide, erreur réseau, formulaire invalide) et la cohérence du design ;
 *  5. SUPPRIME TOUS LES COMPTES ET DONNÉES DE TEST, puis vérifie qu'il ne reste que les vrais comptes.
 *
 * Variables d'environnement (dans .env) : SUPABASE_PROJECT_REF, SUPABASE_ACCESS_TOKEN,
 * VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY.
 * Test ciblé : UX_ONLY=tableau-de-bord (ne joue que l'écran Tableau de bord ; le test complet reste la référence).
 * Options : UX_BASE_URL (tester une application déjà lancée), UX_CAPTURES (dossier des captures,
 * « docs/captures » par défaut), UX_RESULTS (fichier JSON de résultats).
 * La première fois : `npx playwright install chromium`.
 */
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

// Liste de choix du design system (remplace les listes natives du navigateur).
const pickOption = async (scope, label, option) => {
  await scope.getByLabel(label, { exact: true }).click()
  const page = typeof scope.page === 'function' ? scope.page() : scope
  await page.getByRole('menuitemradio', { name: option, exact: true }).click()
}
// Choix proposés par une liste du design system (on l'ouvre, on lit, on referme).
const readOptions = async (scope, label) => {
  const page = typeof scope.page === 'function' ? scope.page() : scope
  await scope.getByLabel(label, { exact: true }).click()
  await page.getByRole('menuitemradio').first().waitFor()
  const names = (await page.getByRole('menuitemradio').allInnerTexts()).map((t) => t.trim().split('\n')[0])
  await page.keyboard.press('Escape')
  return names
}


const REF = process.env.SUPABASE_PROJECT_REF
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN
if (!REF || !TOKEN || !process.env.VITE_SUPABASE_URL || !process.env.VITE_SUPABASE_ANON_KEY) {
  console.error('❌ SUPABASE_PROJECT_REF, SUPABASE_ACCESS_TOKEN, VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY doivent être définis (.env).')
  process.exit(1)
}

const PORT = 5199
const BASE = process.env.UX_BASE_URL ?? `http://127.0.0.1:${PORT}`
const OUT = path.resolve(process.env.UX_CAPTURES ?? 'docs/captures')
const PW = crypto.randomBytes(12).toString('base64url') + 'aA1'
const SIZES = {
  ordinateur: { width: 1440, height: 900 },
  tablette: { width: 768, height: 1024 },
  mobile: { width: 375, height: 812 },
}
// UX_ONLY=tableau-de-bord : test ciblé (seulement les écrans nouveaux ou modifiés) ; sans cette variable : test complet.
const ONLY = process.env.UX_ONLY
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const log = (...a) => console.log(...a)

/* ------------------------------------------------------------------ base de données (API HTTPS) */
async function sql(query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(text)
  return JSON.parse(text)
}

const TEST_USERS = [
  ['ux.admin@kwark.education', 'Alice Admin-Test', 'super_admin'],
  ['ux.membre@kwark.education', 'Marc Membre-Test', 'membre'],
  ['ux.collab@kwark.education', 'Chloé Collab-Test', 'collaborateur'],
  ['ux.collab2@kwark.education', 'Dana Sans-Demande', 'collaborateur'],
  // Une personne au nom et à l'e-mail très longs, pour tester les débordements des listes.
  ['ux.membre.avec.une.adresse.vraiment.tres.tres.longue.pour.tester.le.debordement@kwark.education', 'Anne-Sophie de la Roche-Foucauld-Montmorency-Test', 'membre'],
  ...Array.from({ length: 8 }, (_, i) => [`ux.membre${i + 2}@kwark.education`, `Membre Numéro ${i + 2}`, 'membre']),
]

async function cleanup() {
  await sql(`
    delete from notifications where ticket_id in (select id from tickets where project_id in (select id from projects where name like 'UX %'));
    delete from agent_logs where ticket_id in (select id from tickets where project_id in (select id from projects where name like 'UX %'));
    delete from tickets where project_id in (select id from projects where name like 'UX %');
    delete from project_members where project_id in (select id from projects where name like 'UX %');
    delete from projects where name like 'UX %';
    delete from auth.users where email like 'ux.%@kwark.education';`)
}

async function seed() {
  for (const [email, name, role] of TEST_USERS) {
    await sql(`insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token)
      values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '${email}', extensions.crypt('${PW}', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{"full_name":"${name}"}', now(), now(), '', '', '', '', '', '', '', '');
      insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at, last_sign_in_at)
      select gen_random_uuid(), id, id::text, 'email', jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true), now(), now(), now() from auth.users where email = '${email}';
      update public.profiles set role = '${role}', full_name = '${name}' where email = '${email}';`)
  }
  const long2000 = Array.from({ length: 40 }, (_, i) => `Ligne ${i + 1} : description détaillée avec des accents éàùçêô et un peu de contenu.`).join('\n').slice(0, 2000)
  const veryLongEmail = `${'a'.repeat(60)}.${'b'.repeat(60)}@exemple-tres-long-domaine-pour-test.fr`
  await sql(`
    insert into projects (name, description, created_by) select 'UX Projet Alpha', 'Projet de test avec des tickets de toutes sortes.', id from profiles where email = 'ux.admin@kwark.education';
    insert into projects (name, description, created_by) select 'UX Projet Vide', 'Projet de test sans aucun ticket.', id from profiles where email = 'ux.admin@kwark.education';
    insert into projects (name, description, created_by) select 'UX Projet Autre', 'Projet de test dont personne n’est membre.', id from profiles where email = 'ux.admin@kwark.education';
    insert into project_members (project_id, user_id) select p.id, u.id from projects p, profiles u where p.name = 'UX Projet Alpha' and u.email in ('ux.membre@kwark.education', 'ux.collab@kwark.education');
    insert into project_members (project_id, user_id) select p.id, u.id from projects p, profiles u where p.name = 'UX Projet Vide' and u.email = 'ux.membre@kwark.education';
    insert into tickets (project_id, title, description, status, priority, assignee_id)
      select p.id, t.title, t.d, t.st::ticket_status, t.pr::ticket_priority, case when t.assign then (select id from profiles where email = 'ux.membre@kwark.education') end
      from projects p, (values
        ('Titre de soixante caractères avec accents éàùçêô et ponctuation !', $$${long2000}$$, 'a_faire', 'haute', true),
        ('Supercalifragilisticexpialidocious${'x'.repeat(70)}', 'Titre sans espace très long.', 'en_cours', 'urgente', false),
        ('Ticket bloqué par un prestataire', 'En attente de réponse.', 'bloque', 'normale', true),
        ('Ticket terminé', 'Rien à signaler.', 'fait', 'basse', false),
        ('Ticket normal', '', 'a_faire', 'normale', false)
      ) as t(title, d, st, pr, assign) where p.name = 'UX Projet Alpha';
    insert into tickets (project_id, title, description, source, requester_id, requester_name, requester_email, consent_at, ai_status, status, priority)
      select p.id, 'Demande du collaborateur de test', 'Je n''arrive pas à me connecter à GoodGrades.', 'helpdesk', u.id, u.full_name, u.email, now(), 'ignore', 'a_faire', 'normale'
      from projects p, profiles u where p.name = 'UX Projet Alpha' and u.email = 'ux.collab@kwark.education';
    insert into tickets (project_id, title, description, source, requester_name, requester_email, consent_at, ai_status, status, priority)
      select p.id, 'Demande venue du helpdesk avec une adresse très longue', 'Description courte.', 'helpdesk', 'Visiteur ${'Très'.repeat(15)} Long', '${veryLongEmail}', now(), 'ignore', 'a_faire', 'normale'
      from projects p where p.name = 'UX Projet Alpha';
    delete from notifications where ticket_id in (select id from tickets where project_id in (select id from projects where name like 'UX %'));
    ${timeEntriesSql()}`)
  const [alpha] = await sql(`select id from projects where name = 'UX Projet Alpha'`)
  // Sprint en cours : le tableau du sprint contient tous les tickets du projet de test (effacé avec le projet).
  await sql(`
    insert into sprints (project_id, goal, status, start_date, end_date, started_at) values ('${alpha.id}', 'Objectif de test, avec des accents éàç.', 'actif', current_date - 2, current_date + 11, now());
    update tickets set sprint_id = (select id from sprints where project_id = '${alpha.id}') where project_id = '${alpha.id}'`)
  const [vide] = await sql(`select id from projects where name = 'UX Projet Vide'`)
  const tickets = await sql(`select ticket_number n, title, source, requester_email from tickets where project_id = '${alpha.id}' order by ticket_number`)
  return { alpha: alpha.id, vide: vide.id, tickets }
}


/* ------------------------------------------------------------------ feuilles de temps : dates et données */
const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDaysJs = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const MONDAY = (() => {
  const d = new Date()
  return addDaysJs(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -((d.getDay() + 6) % 7))
})()
const DAY = (n) => isoLocal(addDaysJs(MONDAY, n))
const WEEK_FROM = DAY(0)
const WEEK_TO = DAY(6)
const qs = (v) => `'${String(v).replace(/'/g, "''")}'`
const hoursFr = (minutes) => `${String(Math.round((minutes / 60) * 100) / 100).replace('.', ',')} h`
const LONG_LABEL = 'Réunion d’équipe avec un libellé très long pour tester les débordements éàù'

/** Saisies de départ : (e-mail, projet|null, ticket|null, libellé|null, jour, minutes, commentaire). */
function timeEntriesSql() {
  const rows = [
    ['ux.membre@kwark.education', 'UX Projet Alpha', null, null, DAY(0), 480, ''],
    ['ux.membre@kwark.education', 'UX Projet Alpha', null, null, DAY(1), 360, 'Revue; "cadrage" validé'],
    ['ux.membre@kwark.education', 'UX Projet Alpha', 'Ticket normal', null, DAY(3), 120, ''],
    ['ux.membre@kwark.education', null, null, LONG_LABEL, DAY(2), 60, '=1+1 attention'],
    ['ux.membre@kwark.education', 'UX Projet Alpha', null, null, DAY(-7), 240, ''],
    ['ux.membre@kwark.education', null, null, 'Formation précédente', DAY(-6), 90, ''],
    ['ux.collab@kwark.education', 'UX Projet Alpha', null, null, DAY(0), 120, ''],
    ['ux.collab@kwark.education', null, null, 'Formation', DAY(1), 90, 'Atelier'],
    ['ux.admin@kwark.education', null, null, 'Administration', DAY(0), 60, ''],
  ]
  return rows
    .map(
      ([email, project, ticket, label, date, minutes, comment]) => `
    insert into time_entries (user_id, project_id, ticket_id, activity_label, work_date, duration_minutes, comment)
    select u.id, p.id, ${ticket ? `(select id from tickets where project_id = p.id and title = ${qs(ticket)})` : 'null'}, ${label ? qs(label) : 'null'}, ${qs(date)}, ${minutes}, ${qs(comment)}
    from profiles u left join projects p on p.name = ${project ? qs(project) : 'null'} where u.email = ${qs(email)};`,
    )
    .join('\n')
}

/** Durée (minutes) d'une saisie en base, ou null si elle n'existe pas. */
async function entryMinutes(email, project, label, date) {
  const rows = await sql(`select te.duration_minutes d from time_entries te join profiles u on u.id = te.user_id left join projects p on p.id = te.project_id
    where u.email = ${qs(email)} and te.work_date = ${qs(date)} and p.name is not distinct from ${project ? qs(project) : 'null'} and te.activity_label is not distinct from ${label ? qs(label) : 'null'}`)
  return rows[0]?.d ?? null
}

/** Attend (jusqu'à 8 s) qu'une condition devienne vraie : l'enregistrement automatique est asynchrone. */
async function until(fn, ms = 8000) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    const v = await fn()
    if (v) return v
    await wait(250)
  }
  return null
}

/** Lit un CSV « Excel français » (point-virgule, guillemets) : renvoie la liste des lignes. */
function parseCsv(text) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ';') { row.push(cell); cell = '' }
    else if (c === '\r') { /* ignoré : fin de ligne = \r\n */ }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return rows
}

/* ------------------------------------------------------------------ résultats */
function check(screen, size, label, ok, detail = '') {
  results.push({ screen, size, label, ok: !!ok, detail })
  if (!ok) log(`  ✗ [${screen} · ${size}] ${label}${detail ? ' — ' + detail : ''}`)
}

async function step(screen, size, label, fn) {
  try {
    const r = await fn()
    return r
  } catch (e) {
    check(screen, size, label, false, `erreur du test : ${String(e.message).split('\n').filter(Boolean).slice(0, 4).join(' | ')}`)
  }
}

async function shot(page, name) {
  await mkdir(OUT, { recursive: true })
  await page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 70, fullPage: true }).catch(() => {})
}

/* ------------------------------------------------------------------ contrôles réutilisables */
const settle = async (page) => {
  await page.waitForLoadState('domcontentloaded')
  // Le « status » invisible de la cloche (sr-only) existe toujours : seul un vrai indicateur de chargement compte.
  await page.waitForFunction(() => !document.querySelector('[role="status"]:not(.sr-only):not(.toast-region *)'), null, { timeout: 15000 }).catch(() => {})
  await wait(250)
}

/** Débordements, éléments hors écran, texte coupé, éléments interactifs qui se chevauchent. */
async function layoutProblems(page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth
    const visible = (el) => {
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'
    }
    const inHScroller = (el) => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        const cs = getComputedStyle(p)
        if (/(auto|scroll)/.test(cs.overflowX) && p.scrollWidth > p.clientWidth) return true
        // Rogné par un parent (texte tronqué avec « … ») dont la boîte reste dans l'écran : pas hors écran.
        if (/(hidden|clip)/.test(cs.overflowX)) {
          const pr = p.getBoundingClientRect()
          if (pr.right <= vw + 1 && pr.left >= -1) return true
        }
      }
      return false
    }
    const name = (el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.split(/\s+/).slice(0, 2).join('.') : ''} « ${(el.getAttribute('aria-label') || el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40)} »`
    const out = { docOverflow: document.documentElement.scrollWidth > vw + 1, scrollWidth: document.documentElement.scrollWidth, vw, offscreen: [], clipped: [], overlap: [] }
    const flagged = new Set()
    for (const el of document.querySelectorAll('body *')) {
      if (!visible(el) || el.closest('[aria-hidden="true"], .sr-only, [data-ux-ignore]')) continue
      const r = el.getBoundingClientRect()
      if ((r.right > vw + 1 || r.left < -1) && !inHScroller(el) && !flagged.has(el.parentElement)) {
        flagged.add(el)
        out.offscreen.push(name(el))
      }
      const cs = getComputedStyle(el)
      // (Un champ de saisie défile naturellement ; un conteneur qui contient un tableau défilant est normal.)
      const hasScroller = () => [...el.querySelectorAll('div')].some((d) => /(auto|scroll)/.test(getComputedStyle(d).overflowX) && d.scrollWidth > d.clientWidth)
      if (!/^(input|textarea|select|html|body)$/i.test(el.tagName) && el.scrollWidth > el.clientWidth + 1 && /(hidden|clip)/.test(cs.overflowX) && cs.textOverflow !== 'ellipsis' && el.clientWidth > 0 && !hasScroller()) {
        out.clipped.push(`${name(el)} (contenu ${el.scrollWidth}px dans ${el.clientWidth}px)`)
      }
    }
    // On ne compare que les éléments réellement visibles et cliquables : ceux recouverts par une fenêtre
    // ouverte ou par le menu mobile ne comptent pas.
    const onTop = (el) => {
      const r = el.getBoundingClientRect()
      const hit = document.elementFromPoint(Math.min(Math.max(r.left + r.width / 2, 0), vw - 1), Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1))
      return !!hit && (el.contains(hit) || hit.contains(el))
    }
    const items = [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea')].filter((el) => visible(el) && !el.closest('[aria-hidden="true"], .sr-only') && !(getComputedStyle(el).position === 'fixed' && /^Signaler$/.test((el.innerText || '').trim())) && onTop(el))
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j]
        if (a.contains(b) || b.contains(a)) continue
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect()
        const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left)
        const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top)
        if (w > 3 && h > 3) out.overlap.push(`${name(a)} ⟷ ${name(b)}`)
      }
    }
    out.offscreen = out.offscreen.slice(0, 6)
    out.clipped = out.clipped.slice(0, 6)
    out.overlap = out.overlap.slice(0, 6)
    return out
  })
}

const BADGE_JS = () => {
  const names = ['À faire', 'En cours', 'Bloqué', 'Fait', 'Basse', 'Normale', 'Haute', 'Urgente']
  const map = {}
  for (const el of document.querySelectorAll('span')) {
    const t = el.textContent.trim()
    if (el.closest('[data-etat-sprint]')) continue // état d'un sprint (vert, comme le prototype), pas un statut de ticket
    if (!names.includes(t) || !/rounded-badge|rounded-full/.test(el.className) || !/px-2/.test(el.className)) continue
    const cs = getComputedStyle(el)
    map[t] ??= `${cs.backgroundColor}|${cs.color}|${cs.fontSize}|${cs.fontWeight}|${parseFloat(cs.borderTopLeftRadius) >= 100 ? 'pilule' : cs.borderTopLeftRadius}`
  }
  return map
}
let referenceBadges = null

/** Contrôle complet d'une page : mise en page, axe-core, badges, capture. */
async function audit(page, screen, role, sizeName, { axe = true, capture = true, overlap = true } = {}) {
  await settle(page)
  const label = `${role} · ${screen}`
  const lp = await layoutProblems(page)
  check(label, sizeName, 'aucun défilement horizontal de la page', !lp.docOverflow, `largeur ${lp.scrollWidth}px pour un écran de ${lp.vw}px`)
  check(label, sizeName, 'aucun élément hors écran', lp.offscreen.length === 0, lp.offscreen.join(' ; '))
  check(label, sizeName, 'aucun texte coupé sans « … »', lp.clipped.length === 0, lp.clipped.join(' ; '))
  if (overlap) check(label, sizeName, 'aucun bouton, lien ou champ qui en chevauche un autre', lp.overlap.length === 0, lp.overlap.join(' ; '))
  if (axe) {
    const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    const bad = res.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')
    check(label, sizeName, 'axe-core : aucune erreur critique ou sérieuse', bad.length === 0, bad.map((v) => `${v.id} (${v.nodes.length}) ${v.nodes[0]?.target?.join(' ')}`).join(' ; '))
    const minor = res.violations.filter((v) => v.impact !== 'critical' && v.impact !== 'serious')
    if (minor.length) log(`  ⚠ [${label} · ${sizeName}] axe (mineur) : ${minor.map((v) => v.id).join(', ')}`)
  }
  // Badges de statut et de priorité : identiques partout.
  const badges = await page.evaluate(BADGE_JS)
  if (referenceBadges) {
    for (const [text, style] of Object.entries(badges)) {
      if (referenceBadges[text]) check(label, sizeName, `badge « ${text} » identique au design system`, referenceBadges[text] === style, `${style} ≠ ${referenceBadges[text]}`)
    }
  }
  if (capture) await shot(page, `${role}-${screen.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${sizeName}`)
}

/** Tab : le focus est-il visible ? (sur les n premiers éléments atteints) */
async function focusRingCheck(page, screen, n = 10) {
  let bad = []
  for (let i = 0; i < n; i++) {
    await page.keyboard.press('Tab')
    const info = await page.evaluate(() => {
      const el = document.activeElement
      if (!el || el === document.body) return null
      const cs = getComputedStyle(el)
      const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none'
      return { ring, name: `${el.tagName.toLowerCase()} « ${(el.getAttribute('aria-label') || el.innerText || el.id || '').trim().slice(0, 30)} »` }
    })
    if (info && !info.ring) bad.push(info.name)
  }
  check(screen, 'ordinateur', `focus clavier visible sur les ${n} premiers éléments`, bad.length === 0, bad.join(' ; '))
}

async function login(browser, email, size = SIZES.ordinateur) {
  const ctx = await browser.newContext({ viewport: size, locale: 'fr-FR' })
  const page = await ctx.newPage()
  await page.goto(BASE + '/connexion')
  await page.getByLabel('Adresse e-mail').fill(email)
  await page.getByLabel('Mot de passe').fill(PW)
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/connexion'), { timeout: 20000 })
  await settle(page)
  const state = await ctx.storageState()
  await ctx.close()
  return state
}

async function openAs(browser, state, sizeName) {
  const ctx = await browser.newContext({ viewport: SIZES[sizeName], locale: 'fr-FR', storageState: state })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => check('erreurs JavaScript', sizeName, 'aucune erreur JavaScript dans la page', false, e.message.slice(0, 160)))
  return { ctx, page }
}

/* ------------------------------------------------------------------ tableau de bord (M6) */
const MONTH_SQL = `work_date >= date_trunc('month', now() at time zone 'Europe/Paris')::date and work_date < (date_trunc('month', now() at time zone 'Europe/Paris') + interval '1 month')::date`
const hoursText = (m) => `${String(Math.round((m / 60) * 100) / 100).replace('.', ',')} h`

/** Chiffres attendus, recalculés directement en base (sans passer par l'application) : c'est la référence. */
async function expectedDashboard(ticketsWhere = 'true', hoursWhere = 'true') {
  const [t] = await sql(`select count(*) filter (where status <> 'fait')::int open,
      count(*) filter (where source = 'helpdesk' and (created_at at time zone 'Europe/Paris')::date >= date_trunc('week', now() at time zone 'Europe/Paris')::date)::int neww,
      count(*) filter (where priority = 'urgente' and status <> 'fait')::int urgent,
      count(*) filter (where status = 'bloque')::int blocked
    from tickets where issue_type <> 'epic' and deleted_at is null and (${ticketsWhere})`)
  const [h] = await sql(`select coalesce(sum(duration_minutes), 0)::int minutes from time_entries where ${MONTH_SQL} and ${hoursWhere}`)
  return { open: t.open, neww: t.neww, urgent: t.urgent, blocked: t.blocked, hours: hoursText(h.minutes) }
}

/** Valeurs affichées par les 5 cartes. */
async function readCards(page) {
  const cards = await page.locator('section[aria-label="Indicateurs clés"] > *').evaluateAll((els) => els.map((e) => e.innerText.split('\n').map((s) => s.trim()).filter(Boolean)))
  const by = Object.fromEntries(cards.map((c) => [c[0], c[1]]))
  // Les libellés s'accordent (M9) : « Ticket urgent ouvert » au singulier, « Tickets urgents ouverts » au pluriel.
  const pick = (re) => by[Object.keys(by).find((k) => re.test(k))]
  return { open: pick(/^Tickets? ouverts?$/i), neww: pick(/^Nouvelles? demandes? de la semaine$/i), urgent: pick(/^Tickets? urgents? ouverts?$/i), blocked: pick(/^Tickets? bloqués?$/i), hours: pick(/heures/i) }
}
const cardsOf = (e) => ({ open: String(e.open), neww: String(e.neww), urgent: String(e.urgent), blocked: String(e.blocked), hours: e.hours })
const sameCards = (a, b) => JSON.stringify(a) === JSON.stringify(b)

async function dashboardTests(browser, states, data) {
  log('📊 Tableau de bord (M6)…')
  const membreScope = `project_id in (select pm.project_id from project_members pm join profiles u on u.id = pm.user_id where u.email = 'ux.membre@kwark.education')`
  const membreHours = `user_id = (select id from profiles where email = 'ux.membre@kwark.education')`
  const alphaTickets = `project_id = '${data.alpha}'`
  const states2 = { membre2: await login(browser, 'ux.membre2@kwark.education') }

  /* ----- Accès : visiteur, collaborateur ----- */
  {
    const v = await openAs(browser, undefined, 'ordinateur')
    await step('tableau de bord · visiteur', 'ordinateur', 'redirection', async () => {
      await v.page.goto(BASE + '/tableau-de-bord')
      await v.page.waitForURL(/\/connexion/, { timeout: 8000 })
      check('tableau de bord · visiteur', 'ordinateur', 'un visiteur sans compte est renvoyé vers la connexion', true)
    })
    await v.ctx.close()
    const c = await openAs(browser, states.collab, 'ordinateur')
    await step('tableau de bord · collaborateur', 'ordinateur', 'accès refusé', async () => {
      await c.page.goto(BASE + '/mes-demandes')
      await settle(c.page)
      check('tableau de bord · collaborateur', 'ordinateur', 'l’entrée « Tableau de bord » est absente du menu', (await c.page.getByRole('link', { name: 'Tableau de bord' }).count()) === 0)
      await c.page.goto(BASE + '/tableau-de-bord')
      await settle(c.page)
      check('tableau de bord · collaborateur', 'ordinateur', 'adresse tapée à la main : redirection vers son accueil', !/tableau-de-bord/.test(c.page.url()), c.page.url())
      check('tableau de bord · collaborateur', 'ordinateur', 'aucun chiffre du tableau de bord à l’écran', (await c.page.getByText('Tickets ouverts').count()) === 0)
      // Même en appelant la base directement avec sa session, la fonction refuse.
      const res = await c.page.evaluate(async ({ url, key }) => {
        const tokenKey = Object.keys(localStorage).find((k) => /auth-token$/.test(k))
        const token = JSON.parse(localStorage.getItem(tokenKey)).access_token
        const r = await fetch(`${url}/rest/v1/rpc/get_dashboard`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}' })
        return { status: r.status, body: await r.text() }
      }, { url: process.env.VITE_SUPABASE_URL, key: process.env.VITE_SUPABASE_ANON_KEY })
      check('tableau de bord · collaborateur', 'ordinateur', 'la base refuse aussi l’appel direct (« réservé aux membres et aux super admins »)', res.status >= 400 && /réservé/.test(res.body), `${res.status} ${res.body.slice(0, 100)}`)
    })
    await c.ctx.close()
  }

  /* ----- Membre : trois tailles d'écran, chiffres, isolation ----- */
  const alphaName = 'UX Projet Alpha'
  for (const sizeName of Object.keys(SIZES)) {
    const { ctx, page } = await openAs(browser, states.membre, sizeName)
    await step('tableau de bord · membre', sizeName, 'écran', async () => {
      await page.goto(BASE + '/tableau-de-bord')
      await page.getByRole('heading', { name: 'Tableau de bord', level: 1 }).waitFor({ timeout: 15000 })
      await settle(page)
      await audit(page, 'tableau de bord', 'membre', sizeName)
      const exp = await expectedDashboard(membreScope, membreHours)
      const got = await readCards(page)
      check('tableau de bord · membre', sizeName, 'les 5 cartes affichent les chiffres de la base (ses projets, ses heures)', sameCards(got, cardsOf(exp)), `${JSON.stringify(got)} ≠ ${JSON.stringify(cardsOf(exp))}`)
      const text = await page.locator('main').innerText()
      check('tableau de bord · membre', sizeName, 'les 3 graphiques ont un titre explicite', ['Tickets ouverts par projet', 'Heures par projet', 'Tickets créés et résolus par semaine'].every((t) => text.includes(t)))
      check('tableau de bord · membre', sizeName, 'aucun projet qui n’est pas le sien dans la page', !/UX Projet Autre|GoodGrades|MetaKwark|Kwark LMS/.test(text), 'un nom de projet étranger apparaît')
      const options = await readOptions(page, 'Filtrer par projet')
      check('tableau de bord · membre', sizeName, 'le filtre ne propose que ses projets', JSON.stringify(options) === JSON.stringify(['Tous mes projets', alphaName, 'UX Projet Vide']), options.join(' | '))
      check('tableau de bord · membre', sizeName, 'carte « bloqués » : rouge et cliquable', await page.locator('a[href^="/tickets?statut=bloque"]').evaluate((a) => /danger/.test(a.className)))
      const summaries = await page.locator('figure > p.sr-only').allInnerTexts()
      check('tableau de bord · membre', sizeName, 'chaque graphique a un résumé texte pour les lecteurs d’écran', summaries.length === 3 && summaries.every((s) => s.length > 30), summaries.map((s) => s.slice(0, 50)).join(' | '))
      // Axes avec unités
      check('tableau de bord · membre', sizeName, 'les axes portent leur unité', ['Nombre de tickets ouverts', 'Heures saisies (h)', 'Nombre de tickets', 'Semaine (date du lundi)'].every((t) => text.includes(t)))
    })
    if (sizeName === 'ordinateur') {
      await step('tableau de bord · membre', sizeName, 'filtre par projet', async () => {
        await pickOption(page, 'Filtrer par projet', alphaName)
        await page.waitForFunction(() => !document.querySelector('[role="status"]:not(.sr-only):not(.toast-region *)'))
        const exp = await expectedDashboard(alphaTickets, `${membreHours} and project_id = '${data.alpha}'`)
        await wait(500)
        const got = await readCards(page)
        check('tableau de bord · membre', sizeName, 'filtre sur un projet : les cartes se recalculent', sameCards(got, cardsOf(exp)), `${JSON.stringify(got)} ≠ ${JSON.stringify(cardsOf(exp))}`)
        const href = await page.locator('a[href^="/tickets?statut=bloque"]').getAttribute('href')
        check('tableau de bord · membre', sizeName, 'le lien « bloqués » garde le projet filtré', href === `/tickets?statut=bloque&projet=${data.alpha}&type=hors_epic`, href)
        await page.locator('a[href^="/tickets?statut=bloque"]').click()
        await settle(page)
        const statusValue = await page.getByLabel('Statut', { exact: true }).innerText()
        const projectValue = await page.getByLabel('Projet', { exact: true }).innerText()
        check('tableau de bord · membre', sizeName, 'la page Tickets s’ouvre déjà filtrée (statut « Bloqué », ce projet)', statusValue.trim() === 'Bloqué' && projectValue.trim() === alphaName, `${statusValue} / ${projectValue}`)
        const header = await page.locator('main header').innerText()
        check('tableau de bord · membre', sizeName, 'la liste filtrée contient exactement les tickets bloqués du projet', new RegExp(`^${exp.blocked} ticket`, 'm').test(header.split('\n').find((l) => /ticket/.test(l)) ?? ''), header.replace(/\n/g, ' '))
        await shot(page, 'membre-tickets-filtres-depuis-tableau-de-bord-ordinateur')
      })
      await step('tableau de bord · membre', sizeName, 'projet interdit', async () => {
        // Un membre ne peut pas demander les chiffres d'un projet qui n'est pas le sien.
        const [other] = await sql(`select id from projects where name = 'UX Projet Autre'`)
        const res = await page.evaluate(async ({ url, key, pid }) => {
          const tokenKey = Object.keys(localStorage).find((k) => /auth-token$/.test(k))
          const token = JSON.parse(localStorage.getItem(tokenKey)).access_token
          const r = await fetch(`${url}/rest/v1/rpc/get_dashboard`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_project_id: pid }) })
          return { status: r.status, body: await r.text() }
        }, { url: process.env.VITE_SUPABASE_URL, key: process.env.VITE_SUPABASE_ANON_KEY, pid: other.id })
        check('tableau de bord · membre', sizeName, 'chiffres d’un projet qui n’est pas le sien : refusés par la base', res.status >= 400 && /introuvable/.test(res.body), `${res.status} ${res.body.slice(0, 100)}`)
      })
    }
    await ctx.close()
  }

  /* ----- Clavier et info-bulles (membre, ordinateur) ----- */
  {
    const { ctx, page } = await openAs(browser, states.membre, 'ordinateur')
    await step('tableau de bord · clavier', 'ordinateur', 'graphiques', async () => {
      await page.goto(BASE + '/tableau-de-bord')
      await page.getByRole('heading', { name: 'Tableau de bord', level: 1 }).waitFor({ timeout: 15000 })
      await settle(page)
      // Survol : la valeur apparaît dans une info-bulle.
      const bar = page.getByRole('group', { name: new RegExp(`^${alphaName} :`) }).first()
      await bar.hover()
      const tip = page.getByRole('tooltip')
      check('tableau de bord · clavier', 'ordinateur', 'survol d’une barre : info-bulle avec la valeur', (await tip.count()) === 1 && /ticket/.test(await tip.innerText()), await tip.innerText().catch(() => ''))
      await page.mouse.move(5, 5)
      // Clavier : Tab jusqu'à la première barre.
      await page.getByLabel('Filtrer par projet').focus()
      let reached = false
      for (let i = 0; i < 8 && !reached; i++) {
        await page.keyboard.press('Tab')
        reached = await page.evaluate(() => document.activeElement?.getAttribute('role') === 'group' && /ticket/.test(document.activeElement.getAttribute('aria-label') ?? ''))
      }
      check('tableau de bord · clavier', 'ordinateur', 'Tab atteint les barres du graphique', reached)
      if (reached) {
        const label = await page.evaluate(() => document.activeElement.getAttribute('aria-label'))
        check('tableau de bord · clavier', 'ordinateur', 'au focus : l’info-bulle affiche la valeur lue par le lecteur d’écran', (await tip.count()) === 1 && (await tip.innerText()).includes(label.split(' : ')[1]), label)
        const ring = await page.evaluate(() => { const cs = getComputedStyle(document.activeElement); return cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 })
        check('tableau de bord · clavier', 'ordinateur', 'focus clavier visible sur une barre', ring)
      }
      // Le tableau de données s'ouvre au clavier (Entrée sur le résumé) et donne les mêmes totaux.
      const summary = page.locator('figure summary').first()
      await summary.focus()
      await page.keyboard.press('Enter')
      const rows = await page.locator('figure').first().locator('tbody tr').count()
      check('tableau de bord · clavier', 'ordinateur', '« Afficher les données sous forme de tableau » s’ouvre au clavier', rows >= 1, `${rows} ligne(s)`)
      // Courbes : une zone par semaine, flèches gauche/droite.
      const cols = page.locator('rect[data-col]')
      check('tableau de bord · clavier', 'ordinateur', 'les courbes ont une zone atteignable par semaine (8)', (await cols.count()) === 8, String(await cols.count()))
      await cols.nth(0).focus()
      await page.keyboard.press('ArrowRight')
      const idx = await page.evaluate(() => [...document.querySelectorAll('rect[data-col]')].indexOf(document.activeElement))
      check('tableau de bord · clavier', 'ordinateur', 'flèche droite : passe à la semaine suivante', idx === 1, String(idx))
      const colLabel = await cols.nth(1).getAttribute('aria-label')
      check('tableau de bord · clavier', 'ordinateur', 'chaque semaine est lue « Semaine du … : n créé(s), n résolu(s) »', /^Semaine du .+ : \d+ créés?, \d+ résolus?$/.test(colLabel ?? ''), colLabel)
      check('tableau de bord · clavier', 'ordinateur', 'au focus : info-bulle des deux courbes', /Créés?/.test(await page.locator('div.pointer-events-none:not(.toast-region)').last().innerText().catch(() => '')))
      await shot(page, 'membre-tableau-de-bord-courbes-focus-ordinateur')
    })
    await ctx.close()
  }

  /* ----- Super admin : toute l'équipe ----- */
  for (const sizeName of Object.keys(SIZES)) {
    const { ctx, page } = await openAs(browser, states.admin, sizeName)
    await step('tableau de bord · super admin', sizeName, 'écran', async () => {
      await page.goto(BASE + '/tableau-de-bord')
      await page.getByRole('heading', { name: 'Tableau de bord', level: 1 }).waitFor({ timeout: 15000 })
      await settle(page)
      await audit(page, 'tableau de bord', 'admin', sizeName)
      const exp = await expectedDashboard()
      const got = await readCards(page)
      check('tableau de bord · super admin', sizeName, 'les 5 cartes affichent les chiffres de toute la base (tous les projets, toute l’équipe)', sameCards(got, cardsOf(exp)), `${JSON.stringify(got)} ≠ ${JSON.stringify(cardsOf(exp))}`)
      const names = await sql(`select name from projects order by name`)
      const options = await readOptions(page, 'Filtrer par projet')
      check('tableau de bord · super admin', sizeName, 'le filtre propose tous les projets', names.every((n) => options.some((o) => o.startsWith(n.name))), options.length + ' options')
    })
    await ctx.close()
  }

  /* ----- États : vide, chargement, erreur réseau ----- */
  {
    const { ctx, page } = await openAs(browser, states2.membre2, 'ordinateur')
    await step('tableau de bord · états', 'ordinateur', 'état vide', async () => {
      await page.goto(BASE + '/tableau-de-bord')
      await page.getByRole('heading', { name: 'Tableau de bord', level: 1 }).waitFor({ timeout: 15000 })
      await settle(page)
      const text = await page.locator('main').innerText()
      const got = await readCards(page)
      check('tableau de bord · états', 'ordinateur', 'membre sans projet : tous les chiffres à zéro', got.open === '0' && got.neww === '0' && got.urgent === '0' && got.blocked === '0' && got.hours === '0 h', JSON.stringify(got))
      check('tableau de bord · états', 'ordinateur', 'états vides expliqués dans les graphiques', /Aucun projet à afficher/.test(text) && /Aucune heure saisie ce mois-ci/.test(text) && /Aucun ticket sur les 8 dernières semaines/.test(text))
      await audit(page, 'tableau de bord vide', 'membre-sans-projet', 'ordinateur')
    })
    await ctx.close()
  }
  {
    const { ctx, page } = await openAs(browser, states.membre, 'ordinateur')
    await step('tableau de bord · états', 'ordinateur', 'chargement', async () => {
      await page.route('**/rest/v1/rpc/get_dashboard*', async (r) => { await wait(1800); await r.continue().catch(() => {}) })
      const nav = page.goto(BASE + '/tableau-de-bord')
      const loader = page.getByRole('status').filter({ hasText: /Chargement du tableau de bord/ })
      await loader.waitFor({ timeout: 8000 }).catch(() => {})
      check('tableau de bord · états', 'ordinateur', 'indicateur « Chargement du tableau de bord… » pendant l’attente', (await loader.count()) === 1)
      await shot(page, 'membre-tableau-de-bord-chargement-ordinateur')
      await nav
      await page.unrouteAll({ behavior: 'ignoreErrors' })
    })
    await step('tableau de bord · états', 'ordinateur', 'erreur réseau', async () => {
      await page.route('**/rest/v1/rpc/get_dashboard*', (r) => r.abort())
      await page.goto(BASE + '/tableau-de-bord')
      await settle(page)
      const alert = await page.getByRole('alert').first().innerText().catch(() => '')
      check('tableau de bord · états', 'ordinateur', 'serveur injoignable : message clair en français', /impossible|connexion|réessay/i.test(alert), alert.slice(0, 140))
      check('tableau de bord · états', 'ordinateur', 'bouton « Réessayer » présent', (await page.getByRole('button', { name: 'Réessayer' }).count()) === 1)
      await shot(page, 'membre-tableau-de-bord-erreur-reseau-ordinateur')
      await page.unrouteAll({ behavior: 'ignoreErrors' })
      await page.getByRole('button', { name: 'Réessayer' }).click()
      await settle(page)
      check('tableau de bord · états', 'ordinateur', '« Réessayer » recharge le tableau de bord', (await page.getByText('Tickets ouverts par projet').count()) >= 1)
    })
    await ctx.close()
  }

  /* ----- Temps réel : deux fenêtres (équipe + visiteur du helpdesk) ----- */
  {
    const admin = await openAs(browser, states.admin, 'ordinateur')
    const membre = await openAs(browser, states.membre, 'ordinateur')
    const visitor = await openAs(browser, undefined, 'ordinateur')
    await step('tableau de bord · temps réel', 'ordinateur', 'demande du helpdesk', async () => {
      for (const w of [admin, membre]) {
        await w.page.goto(BASE + '/tableau-de-bord')
        await w.page.getByRole('heading', { name: 'Tableau de bord', level: 1 }).waitFor({ timeout: 15000 })
        await settle(w.page)
      }
      const beforeAdmin = await readCards(admin.page)
      const beforeMembre = await readCards(membre.page)
      await visitor.page.goto(BASE + '/helpdesk')
      await visitor.page.getByLabel('Projet concerné', { exact: true }).waitFor({ timeout: 15000 })
      await pickOption(visitor.page, 'Projet concerné', alphaName)
      await visitor.page.getByLabel('Votre nom').fill('Visiteur Tableau')
      await visitor.page.getByLabel('Votre adresse e-mail').fill('visiteur.tableau.ux@exemple.fr')
      await visitor.page.getByLabel('Titre de la demande').fill('Demande pour tester le tableau de bord')
      await visitor.page.getByLabel(/J.accepte que mes données/).check()
      await visitor.page.getByRole('button', { name: 'Envoyer ma demande' }).click()
      await visitor.page.getByText('Votre demande a bien été envoyée').waitFor({ timeout: 25000 })
      for (const [who, w, before] of [['super admin', admin, beforeAdmin], ['membre', membre, beforeMembre]]) {
        const ok = await w.page
          .waitForFunction(
            ({ open, neww }) => {
              const cards = [...document.querySelectorAll('section[aria-label="Indicateurs clés"] > *')].map((e) => e.innerText.split('\n').map((s) => s.trim()).filter(Boolean))
              const by = Object.fromEntries(cards.map((c) => [c[0], c[1]]))
              return by['Tickets ouverts'] === String(Number(open) + 1) && by['Nouvelles demandes de la semaine'] === String(Number(neww) + 1)
            },
            { open: before.open, neww: before.neww },
            { timeout: 15000 },
          )
          .then(() => true, () => false)
        const after = await readCards(w.page)
        check('tableau de bord · temps réel', 'ordinateur', `${who} : « tickets ouverts » et « nouvelles demandes » montent de 1 sans recharger la page`, ok, `${before.open}/${before.neww} → ${after.open}/${after.neww}`)
        if (who === 'super admin') await shot(w.page, 'admin-tableau-de-bord-temps-reel-ordinateur')
      }
    })
    await visitor.ctx.close()
    await membre.ctx.close()
    await admin.ctx.close()
  }
}

/* ------------------------------------------------------------------ parcours */
async function main() {
  let server
  let browser
  let data
  const started = Date.now()
  const [{ debut }] = await sql(`select now()::text as debut`)
  try {
    log('🧹 Nettoyage préalable des données de test…')
    await cleanup()
    log('🌱 Création des comptes et données de test…')
    data = await seed()

    if (!process.env.UX_BASE_URL) {
      server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' })
      for (let i = 0; i < 60; i++) {
        if (await fetch(BASE).then((r) => r.ok).catch(() => false)) break
        await wait(500)
      }
    }
    const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined
    browser = await chromium.launch({ proxy })

    log('🔑 Connexion des 4 profils de test…')
    const states = {}
    for (const [key, email] of [['admin', 'ux.admin@kwark.education'], ['membre', 'ux.membre@kwark.education'], ['collab', 'ux.collab@kwark.education'], ['collab2', 'ux.collab2@kwark.education']]) {
      states[key] = await login(browser, email)
    }

    const numberOf = (title) => data.tickets.find((t) => t.title.startsWith(title))?.n
    const ticketLong = numberOf('Titre de soixante')
    const ticketUnbroken = numberOf('Supercalifragilistic')
    const ticketHelpdeskLongEmail = numberOf('Demande venue du helpdesk')
    const ticketCollab = numberOf('Demande du collaborateur')

    if (!ONLY) {
    /* ---------- Référence du design system (couleurs, rayons, badges) ---------- */
    {
      const { ctx, page } = await openAs(browser, states.admin, 'ordinateur')
      await page.goto(BASE + '/design-system')
      await settle(page)
      referenceBadges = await page.evaluate(BADGE_JS)
      check('design system', 'ordinateur', 'les 8 badges statut/priorité sont présents', Object.keys(referenceBadges).length === 8, Object.keys(referenceBadges).join(', '))
      const tokens = await page.evaluate(() => {
        const q = (sel) => document.querySelector(sel)
        const primary = [...document.querySelectorAll('button')].find((b) => /bg-action/.test(b.className))
        const cs = (el) => (el ? getComputedStyle(el) : null)
        const input = q('input[type=text], input:not([type])')
        const card = [...document.querySelectorAll('div')].find((d) => /rounded-card/.test(d.className) && /bg-surface/.test(d.className))
        return {
          primaryBg: cs(primary)?.backgroundColor, primaryColor: cs(primary)?.color, primaryRadius: cs(primary)?.borderTopLeftRadius,
          inputRadius: cs(input)?.borderTopLeftRadius, inputBorder: cs(input)?.borderTopColor,
          cardRadius: cs(card)?.borderTopLeftRadius, pageBg: getComputedStyle(document.body).backgroundColor,
        }
      })
      check('design system', 'ordinateur', 'bouton principal : fond #3D57D9, texte blanc', tokens.primaryBg === 'rgb(61, 87, 217)' && tokens.primaryColor === 'rgb(255, 255, 255)', `${tokens.primaryBg} / ${tokens.primaryColor}`)
      check('design system', 'ordinateur', 'rayons : boutons 10 px, champs 10 px, cartes 20 px', tokens.primaryRadius === '10px' && tokens.inputRadius === '10px' && tokens.cardRadius === '20px', `${tokens.primaryRadius} / ${tokens.inputRadius} / ${tokens.cardRadius}`)
      check('design system', 'ordinateur', 'contour des champs #8794AE, fond de page #F7F9FC', tokens.inputBorder === 'rgb(135, 148, 174)' && tokens.pageBg === 'rgb(247, 249, 252)', `${tokens.inputBorder} / ${tokens.pageBg}`)
      await ctx.close()
    }

    /* ---------- Visiteur sans compte ---------- */
    log('👤 Visiteur sans compte…')
    for (const sizeName of Object.keys(SIZES)) {
      const ctx = await browser.newContext({ viewport: SIZES[sizeName], locale: 'fr-FR' })
      const page = await ctx.newPage()
      page.on('pageerror', (e) => check('erreurs JavaScript', sizeName, 'aucune erreur JavaScript dans la page', false, e.message.slice(0, 160)))
      for (const [screen, route] of [['helpdesk', '/helpdesk'], ['mentions RGPD', '/mentions-rgpd'], ['connexion', '/connexion'], ['mot de passe oublié', '/mot-de-passe-oublie'], ['choix du mot de passe (lien invalide)', '/choix-mot-de-passe'], ['page introuvable', '/cette-page-nexiste-pas']]) {
        await step(`visiteur · ${screen}`, sizeName, 'page chargée', async () => {
          await page.goto(BASE + route)
          await audit(page, screen, 'visiteur', sizeName)
        })
      }
      await step('visiteur · accès protégé', sizeName, 'redirection', async () => {
        await page.goto(BASE + '/projets')
        await page.waitForURL(/\/connexion/, { timeout: 8000 })
        check('visiteur · accès protégé', sizeName, '/projets renvoie un visiteur vers la connexion', true)
      })
      await ctx.close()
    }

    {
      // Formulaires du visiteur : invalide, saisie réelle longue, envoi réel, erreur réseau.
      const { ctx, page } = await openAs(browser, undefined, 'ordinateur')
      await step('visiteur · helpdesk (formulaire invalide)', 'ordinateur', 'messages d’erreur', async () => {
        await page.goto(BASE + '/helpdesk')
        await page.getByLabel('Projet concerné', { exact: true }).waitFor({ timeout: 15000 })
        await page.getByRole('button', { name: 'Envoyer ma demande' }).click()
        await wait(300)
        const invalid = await page.locator('[aria-invalid="true"]').count()
        check('visiteur · helpdesk (formulaire invalide)', 'ordinateur', 'les champs obligatoires sont signalés (aria-invalid)', invalid >= 4, `${invalid} champ(s)`)
        // Chaque champ en erreur doit être relié (aria-describedby) à un message en français visible.
        const messages = await page.locator('[aria-invalid="true"]').evaluateAll((els) =>
          els.map((el) => {
            const ids = (el.getAttribute('aria-describedby') || '').split(' ').filter(Boolean)
            return ids.map((id) => document.getElementById(id)?.innerText ?? '').join(' ').trim()
          }),
        )
        check('visiteur · helpdesk (formulaire invalide)', 'ordinateur', 'un message en français sous chaque champ concerné', messages.length >= 4 && messages.every((m) => m.length > 8 && /\s/.test(m)), messages.join(' | ').slice(0, 220))
        await shot(page, 'visiteur-helpdesk-formulaire-invalide-ordinateur')
        await page.getByLabel('Votre adresse e-mail').fill('pas-une-adresse')
        await page.getByRole('button', { name: 'Envoyer ma demande' }).click()
        await wait(200)
        check('visiteur · helpdesk (formulaire invalide)', 'ordinateur', 'e-mail invalide refusé avec un message', /adresse e-mail valide|e-mail/i.test(await page.locator('#' + (await page.getByLabel('Votre adresse e-mail').getAttribute('id')) + '-help').innerText().catch(() => '')))
      })
      await step('visiteur · helpdesk (saisie longue)', 'ordinateur', 'saisie réelle', async () => {
        await page.goto(BASE + '/helpdesk')
        await page.getByLabel('Projet concerné', { exact: true }).waitFor({ timeout: 15000 })
        await pickOption(page, 'Projet concerné', 'UX Projet Alpha')
        const name = 'Élodie-Françoise Müller-Çelik de la Ñoño'
        const email = `visiteur.ux.${'x'.repeat(100)}@exemple-long.fr`
        const title = 'Impossible de télécharger les résultats d’évaluation 2026'
        const desc = Array.from({ length: 40 }, (_, i) => `Ligne ${i + 1} : élève absent, évaluation différée, ça ne marche pas ! `).join('\n').slice(0, 2000)
        await page.getByLabel('Votre nom').pressSequentially(name)
        await page.getByLabel('Votre adresse e-mail').pressSequentially(email)
        await page.getByLabel('Titre de la demande').pressSequentially(title)
        await page.getByLabel('Description').fill(desc.slice(0, 1990))
        await page.getByLabel('Description').pressSequentially(desc.slice(1990, 2000))
        check('visiteur · helpdesk (saisie longue)', 'ordinateur', 'le nom saisi caractère par caractère est complet (le champ garde le focus)', (await page.getByLabel('Votre nom').inputValue()) === name)
        check('visiteur · helpdesk (saisie longue)', 'ordinateur', 'e-mail très long conservé', (await page.getByLabel('Votre adresse e-mail').inputValue()) === email)
        check('visiteur · helpdesk (saisie longue)', 'ordinateur', 'titre de 55+ caractères avec accents conservé', (await page.getByLabel('Titre de la demande').inputValue()) === title)
        check('visiteur · helpdesk (saisie longue)', 'ordinateur', 'description de 2000 caractères conservée', (await page.getByLabel('Description').inputValue()).length === 2000)
        await audit(page, 'helpdesk saisie longue', 'visiteur', 'ordinateur')
        await page.getByLabel(/J.accepte que mes données/).check()
        await page.getByRole('button', { name: 'Envoyer ma demande' }).click()
        await page.getByText('Votre demande a bien été envoyée').waitFor({ timeout: 25000 })
        const txt = await page.locator('main, body').first().innerText()
        check('visiteur · helpdesk (envoi)', 'ordinateur', 'écran de confirmation avec le numéro de la demande', /\d{4}/.test(txt))
        await audit(page, 'helpdesk confirmation', 'visiteur', 'ordinateur')
      })
      await step('visiteur · helpdesk (erreur réseau)', 'ordinateur', 'message clair', async () => {
        await page.route('**/functions/v1/submit-helpdesk', (r) => r.abort())
        await page.goto(BASE + '/helpdesk')
        await settle(page)
        const alert = await page.getByRole('alert').first().innerText().catch(() => '')
        check('visiteur · helpdesk (erreur réseau)', 'ordinateur', 'liste des projets injoignable : message en français + bouton Réessayer', /impossible|réessay|connexion/i.test(alert) && (await page.getByRole('button', { name: /Réessayer/ }).count()) > 0, alert.slice(0, 120))
        await shot(page, 'visiteur-helpdesk-erreur-reseau-ordinateur')
        await page.unrouteAll({ behavior: 'ignoreErrors' })
      })
      await step('visiteur · connexion (identifiants faux)', 'ordinateur', 'message', async () => {
        await page.goto(BASE + '/connexion')
        await page.getByLabel('Adresse e-mail').fill('ux.admin@kwark.education')
        await page.getByLabel('Mot de passe').fill('mauvais-mot-de-passe')
        await page.getByRole('button', { name: 'Se connecter' }).click()
        await page.getByText('E-mail ou mot de passe incorrect.').waitFor({ timeout: 10000 })
        check('visiteur · connexion (identifiants faux)', 'ordinateur', 'message « E-mail ou mot de passe incorrect. »', true)
        await shot(page, 'visiteur-connexion-erreur-ordinateur')
        await page.getByLabel('Adresse e-mail').fill('')
        await page.getByLabel('Mot de passe').fill('')
        await page.getByRole('button', { name: 'Se connecter' }).click()
        await wait(300)
        check('visiteur · connexion (champs vides)', 'ordinateur', 'message d’erreur affiché (champs vides)', (await page.getByRole('alert').count()) > 0 || (await page.locator('[aria-invalid="true"]').count()) > 0)
      })
      await step('visiteur · connexion (clavier)', 'ordinateur', 'focus', async () => {
        await page.goto(BASE + '/connexion')
        await settle(page)
        await focusRingCheck(page, 'visiteur · connexion', 6)
      })
      await ctx.close()
    }

    /* ---------- Collaborateur ---------- */
    log('👤 Collaborateur…')
    for (const sizeName of Object.keys(SIZES)) {
      const { ctx, page } = await openAs(browser, states.collab, sizeName)
      for (const [screen, route] of [['helpdesk', '/helpdesk'], ['mes demandes', '/mes-demandes'], ['fiche de ma demande', `/mes-demandes/${ticketCollab}`], ['feuille de temps', '/feuille-de-temps']]) {
        await step(`collaborateur · ${screen}`, sizeName, 'page chargée', async () => {
          await page.goto(BASE + route)
          await audit(page, screen, 'collaborateur', sizeName)
        })
      }
      await step('collaborateur · accès refusé', sizeName, 'redirection', async () => {
        await page.goto(BASE + '/projets')
        await settle(page)
        check('collaborateur · accès refusé', sizeName, '/projets et /administration ne sont pas accessibles', !/\/projets$/.test(new URL(page.url()).pathname))
        await page.goto(BASE + '/administration')
        await settle(page)
        check('collaborateur · accès refusé', sizeName, '/administration renvoie ailleurs', !/\/administration/.test(new URL(page.url()).pathname))
      })
      await ctx.close()
    }
    {
      const { ctx, page } = await openAs(browser, states.collab, 'ordinateur')
      await step('collaborateur · helpdesk prérempli', 'ordinateur', 'champs', async () => {
        await page.goto(BASE + '/helpdesk')
        await settle(page)
        check('collaborateur · helpdesk prérempli', 'ordinateur', 'nom et e-mail pré-remplis et non modifiables', (await page.getByLabel('Votre adresse e-mail').inputValue()) === 'ux.collab@kwark.education' && (await page.getByLabel('Votre adresse e-mail').getAttribute('readonly')) !== null)
      })
      await step('collaborateur · fiche en lecture seule', 'ordinateur', 'lecture seule', async () => {
        await page.goto(BASE + `/mes-demandes/${ticketCollab}`)
        await settle(page)
        const selects = await page.locator('aside select:not([disabled])').count()
        check('collaborateur · fiche en lecture seule', 'ordinateur', 'aucun champ modifiable (statut, priorité, assigné) dans la fiche', selects === 0, `${selects} champ(s) modifiable(s)`)
        check('collaborateur · fiche en lecture seule', 'ordinateur', 'pas de bouton « Supprimer », « Modifier » ni suggestion IA', (await page.getByRole('button', { name: /Supprimer|^Modifier$/ }).count()) === 0 && (await page.getByText('Suggestion de l’IA').count()) === 0)
      })
      await ctx.close()
    }
    for (const sizeName of Object.keys(SIZES)) {
      const { ctx, page } = await openAs(browser, states.collab2, sizeName)
      await step('collaborateur · liste vide', sizeName, 'état vide', async () => {
        await page.goto(BASE + '/mes-demandes')
        await audit(page, 'mes demandes (liste vide)', 'collaborateur', sizeName)
        check('collaborateur · liste vide', sizeName, 'état vide « Aucune demande pour l’instant »', (await page.getByText('Aucune demande pour l’instant').count()) === 1)
      })
      await ctx.close()
    }

    /* ---------- Membre ---------- */
    log('👤 Membre…')
    for (const sizeName of Object.keys(SIZES)) {
      const { ctx, page } = await openAs(browser, states.membre, sizeName)
      const routes = [
        ['projets', '/projets'],
        ['projet (backlog)', `/projets/${data.alpha}?vue=backlog`],
        ['projet (sprint actif)', `/projets/${data.alpha}?vue=sprint`],
        ['projet sans sprint', `/projets/${data.vide}?vue=sprint`],
        ['projet sans ticket', `/projets/${data.vide}?vue=backlog`],
        ['tickets', '/tickets'],
        ['fiche ticket (titre de 60 caractères)', `/tickets/${ticketLong}`],
        ['fiche ticket (titre sans espace)', `/tickets/${ticketUnbroken}`],
        ['fiche ticket helpdesk (e-mail très long)', `/tickets/${ticketHelpdeskLongEmail}`],
        ['feuille de temps', '/feuille-de-temps'],
        ['tableau de bord', '/tableau-de-bord'],
      ]
      for (const [screen, route] of routes) {
        await step(`membre · ${screen}`, sizeName, 'page chargée', async () => {
          await page.goto(BASE + route)
          await audit(page, screen, 'membre', sizeName)
        })
      }
      await step('membre · accès refusé', sizeName, 'redirection', async () => {
        await page.goto(BASE + '/administration')
        await settle(page)
        check('membre · accès refusé', sizeName, '/administration et /journal-ia ne sont pas accessibles', !/\/administration/.test(new URL(page.url()).pathname))
        await page.goto(BASE + '/journal-ia')
        await settle(page)
        check('membre · accès refusé', sizeName, '/journal-ia renvoie ailleurs', !/\/journal-ia/.test(new URL(page.url()).pathname))
      })
      await ctx.close()
    }

    /* ---------- Super admin : pages ---------- */
    log('👤 Super admin…')
    for (const sizeName of Object.keys(SIZES)) {
      const { ctx, page } = await openAs(browser, states.admin, sizeName)
      for (const [screen, route] of [['projets', '/projets'], ['tickets', '/tickets'], ['administration', '/administration'], ['journal de l’IA', '/journal-ia'], ['design system', '/design-system'], ['fiche ticket', `/tickets/${ticketLong}`]]) {
        await step(`admin · ${screen}`, sizeName, 'page chargée', async () => {
          await page.goto(BASE + route)
          await audit(page, screen, 'admin', sizeName)
        })
      }
      await ctx.close()
    }

    /* ---------- Super admin : fenêtres, saisie réelle, clavier (ordinateur) ---------- */
    {
      const { ctx, page } = await openAs(browser, states.admin, 'ordinateur')

      await step('admin · nouveau projet', 'ordinateur', 'fenêtre', async () => {
        await page.goto(BASE + '/projets')
        await settle(page)
        // Ouverture AU CLAVIER : Tab jusqu'au bouton, Entrée.
        const opener = page.getByRole('button', { name: 'Nouveau projet' })
        await opener.focus()
        await page.keyboard.press('Enter')
        const dialog = page.getByRole('dialog', { name: 'Nouveau projet' })
        await dialog.waitFor()
        check('admin · nouveau projet', 'ordinateur', 'la fenêtre s’ouvre au clavier et le focus entre dedans', await dialog.evaluate((d) => d.contains(document.activeElement)))
        const name = 'UX Projet créé : Éducation numérique — évaluation 2026'
        const nameField = dialog.getByLabel('Nom du projet')
        await nameField.pressSequentially(name, { delay: 5 })
        check('admin · nouveau projet', 'ordinateur', 'le nom tapé caractère par caractère est complet (pas de perte de focus)', (await nameField.inputValue()) === name, `reçu : « ${await nameField.inputValue()} »`)
        check('admin · nouveau projet', 'ordinateur', 'le focus reste dans le champ après la frappe', await nameField.evaluate((el) => el === document.activeElement))
        const desc = Array.from({ length: 70 }, (_, i) => `Ligne ${i + 1} : présentation du projet éàùçêô.`).join('\n').slice(0, 2000)
        const descField = dialog.getByLabel('Description')
        await descField.focus()
        await descField.pressSequentially(desc.slice(0, 300), { delay: 0 })
        await descField.fill(desc)
        check('admin · nouveau projet', 'ordinateur', 'description de 2000 caractères conservée', (await descField.inputValue()).length === 2000)
        // Liste des membres : seulement des « Membre », recherche, pas de débordement.
        const rows = dialog.locator('label:has(input[type=checkbox])')
        const n = await rows.count()
        const badges = await rows.locator('span.rounded-badge').allInnerTexts()
        check('admin · nouveau projet', 'ordinateur', 'liste des membres : uniquement des comptes « Membre »', n > 0 && badges.every((t) => t.trim() === 'Membre'), `${n} lignes ; rôles : ${[...new Set(badges)].join(', ')}`)
        const search = dialog.getByRole('textbox', { name: 'Rechercher une personne' })
        check('admin · nouveau projet', 'ordinateur', 'recherche présente quand la liste dépasse 8 personnes', n > 8 ? (await search.count()) === 1 : (await search.count()) === 0, `${n} personnes`)
        const box = await dialog.boundingBox()
        const overflowRows = await rows.evaluateAll((els, right) => els.filter((e) => e.getBoundingClientRect().right > right + 1).length, box.x + box.width)
        check('admin · nouveau projet', 'ordinateur', 'chaque ligne de la liste reste dans la fenêtre', overflowRows === 0, `${overflowRows} ligne(s) dépassent`)
        const ell = await rows.first().locator('.truncate').first().evaluate((el) => getComputedStyle(el).textOverflow)
        check('admin · nouveau projet', 'ordinateur', 'noms et e-mails tronqués avec « … »', ell === 'ellipsis')
        if (await search.count()) {
          await search.pressSequentially('tres.longue', { delay: 5 })
          check('admin · nouveau projet', 'ordinateur', 'la recherche filtre la liste (adresse très longue retrouvée)', (await rows.count()) === 1, `${await rows.count()} résultat(s)`)
          await search.fill('zzzzz')
          check('admin · nouveau projet', 'ordinateur', 'recherche sans résultat : message clair', (await dialog.getByText(/Aucune personne ne correspond/).count()) === 1)
          await search.fill('')
        }
        await rows.nth(1).locator('input[type=checkbox]').check()
        await audit(page, 'nouveau projet (fenêtre ouverte)', 'admin', 'ordinateur', { axe: true })
        // Clavier : Tab reste dans la fenêtre, Échap ferme, le focus revient au bouton.
        let escaped = false
        for (let i = 0; i < 40; i++) {
          await page.keyboard.press('Tab')
          if (!(await dialog.evaluate((d) => d.contains(document.activeElement)))) escaped = true
        }
        check('admin · nouveau projet', 'ordinateur', 'Tab ne sort jamais de la fenêtre (40 appuis)', !escaped)
        await page.keyboard.press('Escape')
        await dialog.waitFor({ state: 'detached', timeout: 3000 }).catch(() => {})
        check('admin · nouveau projet', 'ordinateur', 'Échap ferme la fenêtre', (await dialog.count()) === 0)
        check('admin · nouveau projet', 'ordinateur', 'le focus revient sur « Nouveau projet »', await opener.evaluate((el) => el === document.activeElement))
        // Validation : nom vide.
        await opener.click()
        await dialog.waitFor()
        await dialog.getByRole('button', { name: 'Créer le projet' }).click()
        check('admin · nouveau projet', 'ordinateur', 'nom vide : message « Le nom du projet est obligatoire. »', (await dialog.getByText('Le nom du projet est obligatoire.').count()) === 1)
        await shot(page, 'admin-nouveau-projet-formulaire-invalide-ordinateur')
        // Création réelle.
        await dialog.getByLabel('Nom du projet').fill(name)
        await dialog.getByLabel('Description').fill('Projet créé par le test UX.')
        await rows.nth(0).locator('input[type=checkbox]').check()
        await dialog.getByRole('button', { name: 'Créer le projet' }).click()
        await dialog.waitFor({ state: 'detached', timeout: 10000 })
        await settle(page)
        await page.getByRole('heading', { name }).waitFor({ timeout: 10000 }).catch(() => {}) // la liste se relit après l'enregistrement
        check('admin · nouveau projet', 'ordinateur', 'le projet créé apparaît dans la liste', (await page.getByRole('heading', { name }).count()) === 1)
        await shot(page, 'admin-projets-apres-creation-ordinateur')
      })

      await step('admin · modifier projet', 'ordinateur', 'fenêtre', async () => {
        await page.getByRole('button', { name: /^Actions du projet UX Projet créé/ }).click()
        await page.getByRole('menuitem', { name: 'Modifier' }).click()
        const dialog = page.getByRole('dialog', { name: 'Modifier le projet' })
        await dialog.waitFor()
        const f = dialog.getByLabel('Nom du projet')
        await f.click()
        await page.keyboard.press('End')
        await page.keyboard.type(' (modifié é)', { delay: 10 })
        check('admin · modifier projet', 'ordinateur', 'saisie continue dans « Modifier le projet » sans perte de focus', (await f.inputValue()).endsWith(' (modifié é)'), await f.inputValue())
        await audit(page, 'modifier projet (fenêtre ouverte)', 'admin', 'ordinateur', { axe: true })
        await dialog.getByRole('button', { name: 'Enregistrer' }).click()
        await dialog.waitFor({ state: 'detached', timeout: 10000 })
        await settle(page)
        await page.getByRole('heading', { name: /\(modifié é\)/ }).waitFor({ timeout: 10000 }).catch(() => {}) // la liste se relit après l'enregistrement
        check('admin · modifier projet', 'ordinateur', 'le nouveau nom apparaît dans la liste', (await page.getByRole('heading', { name: /\(modifié é\)/ }).count()) === 1)
      })

      await step('admin · archiver projet', 'ordinateur', 'confirmation', async () => {
        const btn = page.getByRole('button', { name: /^Actions du projet UX Projet créé/ })
        const archive = async () => { await btn.click(); await page.getByRole('menuitem', { name: 'Archiver' }).click() }
        await archive()
        const dialog = page.getByRole('dialog', { name: 'Archiver ce projet ?' })
        await dialog.waitFor()
        await page.keyboard.press('Escape')
        await dialog.waitFor({ state: 'detached', timeout: 3000 }).catch(() => {})
        check('admin · archiver projet', 'ordinateur', 'Échap ferme la confirmation et le focus revient sur le menu du projet', (await dialog.count()) === 0 && (await btn.evaluate((el) => el === document.activeElement)))
        await archive()
        await dialog.waitFor()
        await dialog.getByRole('button', { name: 'Archiver' }).click()
        await dialog.waitFor({ state: 'detached', timeout: 8000 })
        await settle(page)
        await page.getByRole('heading', { name: /UX Projet créé/ }).waitFor({ state: 'detached', timeout: 10000 }).catch(() => {}) // la liste se relit après l'enregistrement
        check('admin · archiver projet', 'ordinateur', 'le projet disparaît de la liste des actifs', (await page.getByRole('heading', { name: /UX Projet créé/ }).count()) === 0)
      })

      await step('admin · kanban', 'ordinateur', 'glisser-déposer', async () => {
        await page.goto(BASE + `/projets/${data.alpha}?vue=sprint`)
        await settle(page)
        const statusOf = async (n) => (await sql(`select status from tickets where ticket_number = ${n}`))[0].status
        const card = page.getByRole('group', { name: /Ticket \d+ : Ticket normal/ })
        const num = Number((await card.getAttribute('aria-label')).match(/Ticket (\d+)/)[1])
        // Souris
        const from = await card.boundingBox()
        const target = page.locator('section[aria-labelledby="col-en_cours"]')
        const to = await target.boundingBox()
        await page.mouse.move(from.x + from.width / 2, from.y + 20)
        await page.mouse.down()
        await page.mouse.move(from.x + from.width / 2 + 20, from.y + 30, { steps: 5 })
        await page.mouse.move(to.x + to.width / 2, to.y + 80, { steps: 15 })
        await page.mouse.up()
        await wait(900)
        check('admin · kanban', 'ordinateur', 'glisser à la souris vers « En cours » change le statut en base', (await statusOf(num)) === 'en_cours', `statut : ${await statusOf(num)}`)
        await shot(page, 'admin-kanban-apres-glisser-ordinateur')
        // Clavier : Espace pour saisir, flèche pour changer de colonne, Espace pour déposer.
        const card2 = page.getByRole('group', { name: new RegExp(`Ticket ${num} :`) })
        await card2.focus()
        await page.keyboard.press('Space')
        await wait(250)
        await page.keyboard.press('ArrowRight')
        await wait(250)
        await page.keyboard.press('Space')
        await wait(900)
        const after = await statusOf(num)
        check('admin · kanban', 'ordinateur', 'déplacement au clavier (Espace, flèche, Espace) change le statut', after === 'bloque', `statut : ${after}`)
        check('admin · kanban', 'ordinateur', 'les 4 colonnes sont affichées', (await page.locator('section[aria-labelledby^="col-"]').count()) === 4)
      })

      await step('admin · nouveau ticket', 'ordinateur', 'fenêtre', async () => {
        await page.goto(BASE + `/projets/${data.alpha}?vue=backlog`)
        await settle(page)
        const opener = page.getByRole('button', { name: /Nouveau ticket/ })
        await opener.click()
        const dialog = page.getByRole('dialog', { name: 'Nouveau ticket' })
        await dialog.waitFor()
        await dialog.getByRole('button', { name: 'Créer le ticket' }).click()
        check('admin · nouveau ticket', 'ordinateur', 'titre vide : message d’erreur sous le champ', (await dialog.locator('[aria-invalid="true"]').count()) === 1 && /obligatoire/i.test(await dialog.innerText()))
        const title = 'Impossible d’exporter les résultats — élève absent 2026'
        const titleField = dialog.getByLabel('Titre')
        await titleField.pressSequentially(title, { delay: 5 })
        check('admin · nouveau ticket', 'ordinateur', 'titre de 55 caractères tapé sans perte de focus', (await titleField.inputValue()) === title, await titleField.inputValue())
        const desc = Array.from({ length: 36 }, (_, i) => `Ligne ${i + 1} : étapes pour reproduire, résultat attendu éàùç.`).join('\n').slice(0, 2000)
        await dialog.getByLabel('Description').click()
        await dialog.getByLabel('Description').pressSequentially(desc.slice(0, 200), { delay: 0 })
        await dialog.getByLabel('Description').fill(desc)
        check('admin · nouveau ticket', 'ordinateur', 'description de 2000 caractères conservée', (await dialog.getByLabel('Description').inputValue()).length === 2000)
        await pickOption(dialog, 'Priorité', 'Haute')
        await audit(page, 'nouveau ticket (fenêtre ouverte)', 'admin', 'ordinateur')
        await dialog.getByRole('button', { name: 'Créer le ticket' }).click()
        await dialog.waitFor({ state: 'detached', timeout: 10000 })
        await settle(page)
        check('admin · nouveau ticket', 'ordinateur', 'le ticket créé apparaît dans le backlog', (await page.getByText(title).count()) >= 1)
      })

      await step('admin · fiche ticket', 'ordinateur', 'actions', async () => {
        await page.goto(BASE + `/tickets/${ticketLong}`)
        await settle(page)
        await pickOption(page, 'Statut', 'En cours')
        await wait(700)
        check('admin · fiche ticket', 'ordinateur', 'changer le statut dans le panneau latéral l’enregistre', (await sql(`select status from tickets where ticket_number = ${ticketLong}`))[0].status === 'en_cours')
        // Commentaires : saisie réelle, modification, suppression.
        const text = 'Bonjour, j’ai vérifié : le problème vient de l’export « résultats élèves » — voir ticket précédent. ' + 'é'.repeat(300)
        const area = page.getByRole('textbox', { name: 'Note interne' })
        await area.pressSequentially(text.slice(0, 120), { delay: 2 })
        check('admin · fiche ticket', 'ordinateur', 'commentaire saisi sans perte de focus', (await area.inputValue()) === text.slice(0, 120))
        await area.fill(text)
        await page.getByRole('button', { name: 'Ajouter la note' }).click()
        await page.getByText('Bonjour, j’ai vérifié').first().waitFor({ timeout: 8000 })
        check('admin · fiche ticket', 'ordinateur', 'le commentaire est publié', true)
        await page.getByRole('button', { name: 'Modifier mon commentaire' }).click()
        const edit = page.getByLabel('Modifier le commentaire')
        await edit.fill('Commentaire modifié é')
        await page.getByRole('button', { name: /^Enregistrer$/ }).click()
        await page.getByText('Commentaire modifié é').waitFor({ timeout: 8000 })
        check('admin · fiche ticket', 'ordinateur', 'le commentaire est modifié', true)
        await audit(page, 'fiche ticket avec commentaire', 'admin', 'ordinateur')
        await page.getByRole('button', { name: 'Supprimer mon commentaire' }).click()
        const del = page.getByRole('dialog', { name: 'Supprimer ce commentaire ?' })
        await del.waitFor()
        await del.getByRole('button', { name: 'Supprimer' }).click()
        await del.waitFor({ state: 'detached', timeout: 8000 })
        check('admin · fiche ticket', 'ordinateur', 'le commentaire est supprimé après confirmation', (await page.getByText('Commentaire modifié é').count()) === 0)
        // Fenêtre « Modifier » du ticket
        await page.getByRole('button', { name: 'Modifier', exact: true }).first().click()
        const dlg = page.getByRole('dialog', { name: /Modifier le ticket/ })
        await dlg.waitFor()
        const t = dlg.getByLabel('Titre')
        await t.click()
        await page.keyboard.press('End')
        await page.keyboard.type(' é!', { delay: 10 })
        check('admin · fiche ticket', 'ordinateur', 'modifier le ticket : saisie sans perte de focus', (await t.inputValue()).endsWith(' é!'))
        await page.keyboard.press('Escape')
        await dlg.waitFor({ state: 'detached', timeout: 3000 }).catch(() => {})
        check('admin · fiche ticket', 'ordinateur', 'Échap ferme « Modifier le ticket »', (await dlg.count()) === 0)
      })

      await step('admin · page Tickets (filtres)', 'ordinateur', 'filtres', async () => {
        await page.goto(BASE + '/tickets')
        await settle(page)
        const rows = () => page.locator('main table tbody tr').count()
        const total = await rows()
        await pickOption(page, 'Statut', 'Bloqué')
        await wait(200)
        const blocked = await rows()
        check('admin · page Tickets (filtres)', 'ordinateur', 'le filtre « Statut » réduit la liste', blocked < total && blocked >= 1, `${total} → ${blocked}`)
        await pickOption(page, 'Priorité', 'Basse')
        await wait(200)
        check('admin · page Tickets (filtres)', 'ordinateur', 'filtres cumulés sans résultat : état vide clair', (await page.getByText('Aucun ticket ne correspond').count()) === 1)
        await shot(page, 'admin-tickets-aucun-resultat-ordinateur')
        await page.getByRole('button', { name: 'Réinitialiser les filtres' }).click()
        await wait(200)
        check('admin · page Tickets (filtres)', 'ordinateur', 'réinitialiser les filtres rétablit toute la liste', (await rows()) === total)
        // Frappe rapide : aucune lettre ne doit se perdre (la recherche vit dans l'adresse, qui suit avec un léger retard).
        for (const [screen, where] of [['admin · page Tickets (filtres)', '/tickets'], ['admin · backlog', `/projets/${data.alpha}?vue=backlog`]]) {
          await page.goto(BASE + where)
          await settle(page)
          const search = page.getByLabel('Rechercher un ticket', { exact: true })
          await search.pressSequentially('exporter', { delay: 10 })
          await wait(800)
          check(screen, 'ordinateur', 'recherche tapée vite : aucune lettre perdue, et reprise dans l’adresse', (await search.inputValue()) === 'exporter' && page.url().includes('q=exporter'), `${await search.inputValue()} · ${page.url()}`)
        }
      })

      await step('admin · administration', 'ordinateur', 'fenêtres', async () => {
        await page.goto(BASE + '/administration')
        await settle(page)
        const opener = page.getByRole('button', { name: /Créer un utilisateur/ })
        await opener.click()
        const dialog = page.getByRole('dialog', { name: 'Créer un utilisateur' })
        await dialog.waitFor()
        const nameField = dialog.getByLabel('Nom complet')
        const fullName = 'Jean-Baptiste Élisabeth Dupont-Lefèvre'
        await nameField.pressSequentially(fullName, { delay: 5 })
        check('admin · administration', 'ordinateur', 'nom complet tapé sans perte de focus', (await nameField.inputValue()) === fullName, await nameField.inputValue())
        const mail = dialog.getByLabel('Adresse e-mail')
        await mail.pressSequentially('quelquun@gmail.com', { delay: 5 })
        check('admin · administration', 'ordinateur', 'e-mail tapé sans perte de focus', (await mail.inputValue()) === 'quelquun@gmail.com')
        await dialog.getByRole('button', { name: /Créer|Envoyer/ }).last().click()
        await wait(500)
        check('admin · administration', 'ordinateur', 'adresse hors @kwark.education : refus avec message clair', /kwark\.education/i.test(await dialog.innerText()))
        await audit(page, 'créer un utilisateur (fenêtre ouverte)', 'admin', 'ordinateur')
        await page.keyboard.press('Escape')
        await dialog.waitFor({ state: 'detached', timeout: 3000 }).catch(() => {})
        check('admin · administration', 'ordinateur', 'Échap ferme la fenêtre, le focus revient au bouton', (await dialog.count()) === 0 && (await opener.evaluate((el) => el === document.activeElement)))
        // Modifier un utilisateur
        const search = page.getByRole('textbox', { name: 'Rechercher' })
        await search.pressSequentially('ux.collab2', { delay: 5 })
        check('admin · administration', 'ordinateur', 'recherche d’un utilisateur sans perte de focus', (await search.inputValue()) === 'ux.collab2')
        await page.getByRole('button', { name: /Modifier/ }).first().click()
        const edit = page.getByRole('dialog', { name: 'Modifier l’utilisateur' })
        await edit.waitFor()
        // Le nom et l'e-mail ne se modifient pas ici : on vérifie le rôle (liste) et que le focus reste dans la fenêtre.
        check('admin · administration', 'ordinateur', 'modifier l’utilisateur : l’e-mail de la personne est affiché', /ux\.collab2/.test(await edit.innerText()))
        await audit(page, 'modifier l’utilisateur (fenêtre ouverte)', 'admin', 'ordinateur')
        for (let i = 0; i < 12; i++) await page.keyboard.press('Tab')
        check('admin · administration', 'ordinateur', 'modifier l’utilisateur : le focus reste piégé dans la fenêtre', await edit.evaluate((el) => el.contains(document.activeElement)))
        await page.keyboard.press('Escape')
        await edit.waitFor({ state: 'detached', timeout: 3000 }).catch(() => {})
        check('admin · administration', 'ordinateur', 'Échap ferme « Modifier l’utilisateur »', (await edit.count()) === 0)
      })

      await step('admin · clavier', 'ordinateur', 'focus', async () => {
        await page.goto(BASE + '/projets')
        await settle(page)
        await focusRingCheck(page, 'admin · projets', 14)
        await page.goto(BASE + `/tickets/${ticketLong}`)
        await settle(page)
        await focusRingCheck(page, 'admin · fiche ticket', 14)
      })
      await ctx.close()
    }

    /* ---------- Feuilles de temps (F5) ---------- */
    log('⏱  Feuilles de temps…')
    const DAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi']
    const hoursCell = (page, title, dayIndex) => page.getByLabel(new RegExp(`^Heures, ${title}, ${DAYS[dayIndex]}`))
    const cellError = (page, title, dayIndex) => hoursCell(page, title, dayIndex).locator('xpath=ancestor::td').getByRole('alert')
    const typeHours = async (page, title, dayIndex, text) => {
      const input = hoursCell(page, title, dayIndex)
      await input.fill(text)
      await page.keyboard.press('Tab')
    }
    const SAISIE = 'membre · saisie des heures'

    {
      const { ctx, page } = await openAs(browser, states.membre, 'ordinateur')

      await step(SAISIE, 'ordinateur', 'grille issue de la base', async () => {
        await page.goto(BASE + '/feuille-de-temps')
        await settle(page)
        await page.getByText('Ticket normal').first().waitFor({ timeout: 10000 }).catch(() => {}) // les titres des tickets arrivent juste après les heures
        check(SAISIE, 'ordinateur', 'les lignes déjà saisies s’affichent : projet, ticket, hors projet (libellé long)', (await page.getByText('Ticket normal').count()) >= 1 && (await page.getByText(LONG_LABEL).count()) === 1, `ticket ${await page.getByText('Ticket normal').count()}, libellé long ${await page.getByText(LONG_LABEL).count()}`)
        check(SAISIE, 'ordinateur', 'total de la semaine = somme des heures (17 h)', (await page.locator('tfoot td').last().innerText()).trim() === '17 h', await page.locator('tfoot td').last().innerText())
        check(SAISIE, 'ordinateur', 'samedi et dimanche vides : une seule colonne « Sam · Dim »', (await page.locator('thead th').count()) === 8)
        await page.getByRole('button', { name: /^Sam · Dim/ }).click()
        check(SAISIE, 'ordinateur', 'les 7 jours du lundi au dimanche sont affichés', (await page.locator('thead th').count()) === 9, `${await page.locator('thead th').count()} colonnes`)
        check(SAISIE, 'ordinateur', 'la semaine affichée est la semaine en cours', new RegExp(`Semaine \\d+`).test(await page.locator('main h2[aria-live]').innerText()))
        await audit(page, 'feuille de temps remplie', 'membre', 'ordinateur')
      })

      await step(SAISIE, 'ordinateur', 'ajouter une ligne', async () => {
        const opener = page.getByRole('button', { name: 'Ajouter une ligne' }).first()
        await opener.click()
        const dialog = page.getByRole('dialog', { name: 'Ajouter une ligne' })
        await dialog.waitFor()
        await dialog.getByRole('button', { name: 'Ajouter la ligne' }).click()
        check(SAISIE, 'ordinateur', 'formulaire vide (type « Ticket ») : message sous le champ « Ticket »', /Choisissez un ticket/.test(await dialog.innerText()) && (await dialog.getByLabel('Ticket', { exact: true }).getAttribute('aria-invalid')) === 'true')
        await audit(page, 'ajouter une ligne (panneau ouvert)', 'membre', 'ordinateur')
        await dialog.getByRole('radio', { name: /^Projet \(sans ticket\)/ }).check({ force: true })
        const options = await readOptions(dialog, 'Projet (facultatif)')
        check(SAISIE, 'ordinateur', 'un membre ne voit que SES projets actifs (pas « UX Projet Autre »)', !options.some((o) => /Projet Autre/.test(o)) && options.some((o) => /Projet Vide/.test(o)) && options.some((o) => /Aucun \(hors projet\)/.test(o)), options.join(' | '))
        await pickOption(dialog, 'Projet (facultatif)', 'UX Projet Vide')
        check(SAISIE, 'ordinateur', 'un projet choisi : « Facturable » passe à Oui par défaut', await dialog.getByRole('radio', { name: 'Oui' }).isChecked())
        await dialog.getByRole('button', { name: 'Ajouter la ligne' }).click()
        await dialog.waitFor({ state: 'detached' })
        check(SAISIE, 'ordinateur', 'la ligne « UX Projet Vide » apparaît et le focus revient au bouton', (await hoursCell(page, 'UX Projet Vide', 0).count()) === 1 && (await opener.evaluate((el) => el === document.activeElement)))
        // Même ligne une deuxième fois : refusée
        await opener.click()
        const again = page.getByRole('dialog', { name: 'Ajouter une ligne' })
        await again.getByRole('radio', { name: /^Projet \(sans ticket\)/ }).check({ force: true })
        await pickOption(again, 'Projet (facultatif)', 'UX Projet Vide')
        await again.getByRole('button', { name: 'Ajouter la ligne' }).click()
        check(SAISIE, 'ordinateur', 'une ligne déjà présente est refusée avec un message clair', /existe déjà/.test(await again.innerText()))
        await page.keyboard.press('Escape')
        await again.waitFor({ state: 'detached' })
      })

      await step(SAISIE, 'ordinateur', 'saisie des heures', async () => {
        const P = 'UX Projet Vide'
        const M = 'ux.membre@kwark.education'
        await typeHours(page, P, 0, '1,5')
        check(SAISIE, 'ordinateur', '« 1,5 » enregistré automatiquement : 90 minutes en base', !!(await until(async () => (await entryMinutes(M, P, null, DAY(0))) === 90)))
        check(SAISIE, 'ordinateur', 'confirmation « Enregistré à… » affichée', !!(await until(async () => /Enregistré à \d\d:\d\d/.test(await page.getByText(/Enregistré à|Enregistrement|Chaque case/).first().innerText()))))
        await typeHours(page, P, 1, '1h30')
        check(SAISIE, 'ordinateur', '« 1h30 » enregistré : 90 minutes en base', !!(await until(async () => (await entryMinutes(M, P, null, DAY(1))) === 90)))
        await typeHours(page, P, 2, '0,3')
        const e1 = cellError(page, P, 2)
        await e1.waitFor()
        check(SAISIE, 'ordinateur', '« 0,3 » (pas de 15 minutes) : message sous la case concernée', /multiple de 15 minutes/.test(await e1.innerText()) && (await hoursCell(page, P, 2).getAttribute('aria-invalid')) === 'true')
        check(SAISIE, 'ordinateur', 'rien n’est enregistré tant que la saisie est invalide', (await entryMinutes(M, P, null, DAY(2))) === null)
        check(SAISIE, 'ordinateur', 'le message d’erreur est relié à la case (aria-describedby)', !!(await hoursCell(page, P, 2).getAttribute('aria-describedby')))
        await audit(page, 'feuille de temps (erreur dans une case)', 'membre', 'ordinateur', { axe: true })
        await typeHours(page, P, 2, '0,25')
        check(SAISIE, 'ordinateur', 'correction en « 0,25 » : enregistré (15 minutes) et message effacé', !!(await until(async () => (await entryMinutes(M, P, null, DAY(2))) === 15)) && (await cellError(page, P, 2).count()) === 0)
        await typeHours(page, P, 3, 'abc')
        check(SAISIE, 'ordinateur', '« abc » : message « Format non reconnu » avec exemple', /Format non reconnu.*1,5 ou 1h30/.test(await cellError(page, P, 3).innerText()))
        await typeHours(page, P, 3, '')
        check(SAISIE, 'ordinateur', 'case vidée : le message disparaît et rien n’est enregistré', (await cellError(page, P, 3).count()) === 0 && (await entryMinutes(M, P, null, DAY(3))) === null)
        await typeHours(page, P, 4, '25')
        check(SAISIE, 'ordinateur', '« 25 » : message « 24 heures »', /24 heures/.test(await cellError(page, P, 4).innerText()))
        await typeHours(page, P, 4, '')
        // Vider une case supprime la saisie
        await typeHours(page, P, 0, '')
        check(SAISIE, 'ordinateur', 'vider une case supprime la saisie en base', !!(await until(async () => (await entryMinutes(M, P, null, DAY(0))) === null)))
        // Entrée valide aussi (puis la case perd le focus)
        const monday = hoursCell(page, P, 0)
        await monday.fill('2')
        await monday.press('Enter')
        check(SAISIE, 'ordinateur', 'la touche Entrée enregistre la case', !!(await until(async () => (await entryMinutes(M, P, null, DAY(0))) === 120)) && !(await monday.evaluate((el) => el === document.activeElement)))
        const rowTotal = await page.getByRole('row').filter({ has: hoursCell(page, P, 0) }).locator('td').last().innerText()
        check(SAISIE, 'ordinateur', 'total de la ligne : 2 + 1,5 + 0,25 = 3,75 h', rowTotal.trim() === '3,75 h', rowTotal)
        check(SAISIE, 'ordinateur', 'total de la semaine mis à jour : 17 + 3,75 = 20,75 h', (await page.locator('tfoot td').last().innerText()).trim() === '20,75 h', await page.locator('tfoot td').last().innerText())
      })

      await step(SAISIE, 'ordinateur', 'ligne hors projet et limite de 24 h', async () => {
        const P = 'UX Projet Vide'
        const M = 'ux.membre@kwark.education'
        await page.getByRole('button', { name: 'Ajouter une ligne' }).first().click()
        const dialog = page.getByRole('dialog', { name: 'Ajouter une ligne' })
        await dialog.getByRole('radio', { name: /^Formation/ }).check({ force: true })
        await dialog.getByRole('button', { name: 'Ajouter la ligne' }).click()
        check(SAISIE, 'ordinateur', 'hors projet sans libellé : message sous le champ « Libellé »', /Indiquez un libellé/.test(await dialog.innerText()) && (await dialog.getByLabel('Libellé', { exact: true }).getAttribute('aria-invalid')) === 'true')
        const label = dialog.getByLabel('Libellé', { exact: true })
        await label.pressSequentially('Formation éàù', { delay: 5 })
        check(SAISIE, 'ordinateur', 'libellé libre tapé avec accents sans perte de focus', (await label.inputValue()) === 'Formation éàù')
        await dialog.getByRole('button', { name: 'Ajouter la ligne' }).click()
        await dialog.waitFor({ state: 'detached' })
        await typeHours(page, 'Formation éàù', 3, '8')
        check(SAISIE, 'ordinateur', 'saisie hors projet : 480 minutes en base avec le libellé', !!(await until(async () => (await entryMinutes(M, null, 'Formation éàù', DAY(3))) === 480)))
        // 24 h dans la journée : vendredi, 24 h sur le projet, puis un quart d'heure de trop sur « Formation »
        await typeHours(page, P, 4, '24')
        check(SAISIE, 'ordinateur', '24 h pile dans une journée : accepté', !!(await until(async () => (await entryMinutes(M, P, null, DAY(4))) === 1440)))
        await typeHours(page, 'Formation éàù', 4, '0,25')
        const e = cellError(page, 'Formation éàù', 4)
        await e.waitFor()
        check(SAISIE, 'ordinateur', 'au-delà de 24 h : message de la base sous la case (« Maximum 24 h par jour… »)', /Maximum 24 h par jour/.test(await e.innerText()), await e.innerText())
        check(SAISIE, 'ordinateur', 'la saisie refusée n’est pas enregistrée', (await entryMinutes(M, null, 'Formation éàù', DAY(4))) === null)
        check(SAISIE, 'ordinateur', 'le résumé indique une saisie non enregistrée', /non enregistrée/.test(await page.getByText(/non enregistrée|Enregistré à/).first().innerText()))
        await typeHours(page, 'Formation éàù', 4, '')
        await typeHours(page, P, 4, '')
        await until(async () => (await entryMinutes(M, P, null, DAY(4))) === null)
      })

      await step(SAISIE, 'ordinateur', 'navigation entre les semaines', async () => {
        const group = page.locator('main h2[aria-live]')
        const before = await group.innerText()
        await page.getByRole('button', { name: 'Suivant : semaine', exact: true }).click()
        await page.waitForFunction((b) => document.querySelector('main h2[aria-live]').innerText !== b, before)
        const next = await group.innerText()
        check(SAISIE, 'ordinateur', '« Suivant » change la période affichée', next !== before, `${before} → ${next}`)
        check(SAISIE, 'ordinateur', 'les cases de la semaine suivante sont vides', (await page.locator('tbody input').evaluateAll((els) => els.every((e) => e.value === ''))) === true)
        check(SAISIE, 'ordinateur', '« Aujourd’hui » est active hors semaine en cours', await page.getByRole('button', { name: 'Aujourd’hui' }).isEnabled())
        await page.getByRole('button', { name: 'Aujourd’hui' }).click()
        await page.waitForFunction((b) => document.querySelector('main h2[aria-live]').innerText === b, before)
        check(SAISIE, 'ordinateur', '« Aujourd’hui » ramène à la semaine en cours (et se désactive)', (await group.innerText()) === before && (await page.getByRole('button', { name: 'Aujourd’hui' }).isDisabled()))
        await page.getByRole('button', { name: 'Précédent : semaine', exact: true }).click()
        await page.waitForFunction((b) => document.querySelector('main h2[aria-live]').innerText !== b, before)
        check(SAISIE, 'ordinateur', 'la semaine précédente affiche ses heures (4 h sur UX Projet Alpha)', (await hoursCell(page, 'UX Projet Alpha', 0).inputValue()) === '4')
      })

      await step(SAISIE, 'ordinateur', 'copier les lignes de la semaine précédente', async () => {
        // Rechargement : les lignes ajoutées à la main disparaissent ; on va sur la semaine suivante et on copie la semaine en cours.
        await page.goto(BASE + '/feuille-de-temps')
        await settle(page)
        await page.getByRole('button', { name: 'Suivant : semaine', exact: true }).click()
        await page.getByText('Aucune ligne cette semaine').waitFor()
        check(SAISIE, 'ordinateur', 'semaine sans ligne : état vide avec « Ajouter une ligne »', (await page.getByRole('button', { name: 'Ajouter une ligne' }).count()) >= 1)
        await audit(page, 'feuille de temps (semaine vide)', 'membre', 'ordinateur')
        await page.getByRole('button', { name: /Copier les lignes de la semaine précédente/ }).click()
        await page.getByText(/ligne(s)? copiée(s)? de la semaine précédente/).waitFor()
        const [{ n }] = await sql(`select count(*) n from (select distinct project_id, ticket_id, lower(coalesce(activity_label,'')) from time_entries te join profiles u on u.id = te.user_id where u.email = 'ux.membre@kwark.education' and te.work_date between ${qs(WEEK_FROM)} and ${qs(WEEK_TO)}) s`)
        const rowsShown = await page.locator('tbody tr:has(th)').count() // sans la ligne « + Ajouter une ligne »
        check(SAISIE, 'ordinateur', `toutes les lignes de la semaine en cours sont copiées (${n})`, rowsShown === Number(n), `${rowsShown} affichées pour ${n}`)
        check(SAISIE, 'ordinateur', 'les lignes sont copiées SANS les heures', (await page.locator('tbody input').evaluateAll((els) => els.every((e) => e.value === ''))) === true)
        await page.getByRole('button', { name: /Copier les lignes de la semaine précédente/ }).click()
        await page.getByText(/déjà là/).waitFor()
        check(SAISIE, 'ordinateur', 'recopier ne crée pas de doublon (message « déjà là »)', (await page.locator('tbody tr:has(th)').count()) === rowsShown)
        const remove = page.getByRole('button', { name: /^Retirer la ligne/ }).first()
        await remove.click()
        check(SAISIE, 'ordinateur', 'on peut retirer une ligne vide', (await page.locator('tbody tr:has(th)').count()) === rowsShown - 1)
      })

      await step(SAISIE, 'ordinateur', 'clavier', async () => {
        await page.goto(BASE + '/feuille-de-temps')
        await settle(page)
        const first = page.locator('tbody input').first()
        await first.focus()
        await page.keyboard.press('Tab')
        check(SAISIE, 'ordinateur', 'Tab passe d’une case à la suivante (jour suivant)', await page.locator('tbody input').nth(1).evaluate((el) => el === document.activeElement))
        await page.keyboard.press('Shift+Tab')
        check(SAISIE, 'ordinateur', 'Maj+Tab revient à la case précédente', await first.evaluate((el) => el === document.activeElement))
        await focusRingCheck(page, SAISIE, 12)
        const label = await first.getAttribute('aria-label')
        check(SAISIE, 'ordinateur', 'chaque case a un libellé complet (ligne + jour)', /^Heures, .+, (lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche) \d/.test(label ?? ''), label ?? '')
      })

      await step(SAISIE, 'ordinateur', 'erreur réseau', async () => {
        await page.route('**/rest/v1/time_entries*', (route) => route.abort('failed'))
        await page.goto(BASE + '/feuille-de-temps')
        await page.getByRole('button', { name: 'Réessayer' }).waitFor()
        check(SAISIE, 'ordinateur', 'erreur réseau : message en français + « Réessayer »', /Impossible|connexion|serveur/i.test(await page.getByRole('alert').first().innerText()))
        await audit(page, 'feuille de temps (erreur réseau)', 'membre', 'ordinateur')
        await page.unroute('**/rest/v1/time_entries*')
        await page.getByRole('button', { name: 'Réessayer' }).click()
        await page.locator('tbody input').first().waitFor()
        check(SAISIE, 'ordinateur', '« Réessayer » recharge la grille', (await page.locator('tbody input').count()) > 0)
      })
      await ctx.close()
    }

    // Tablette et mobile : la grille défile à l'horizontale DANS son cadre, jamais la page.
    for (const sizeName of ['tablette', 'mobile']) {
      const { ctx, page } = await openAs(browser, states.membre, sizeName)
      await step(SAISIE, sizeName, 'grille', async () => {
        await page.goto(BASE + '/feuille-de-temps')
        await audit(page, 'feuille de temps remplie', 'membre', sizeName)
        const scroller = await page.locator('table').first().evaluate((t) => {
          const box = t.parentElement
          return { scrolls: box.scrollWidth > box.clientWidth, page: document.documentElement.scrollWidth <= window.innerWidth + 1 }
        })
        check(SAISIE, sizeName, 'la grille défile dans son cadre, la page ne défile pas', scroller.page, JSON.stringify(scroller))
        await page.getByRole('button', { name: 'Ajouter une ligne' }).first().click()
        await audit(page, 'ajouter une ligne (fenêtre ouverte)', 'membre', sizeName)
        await page.keyboard.press('Escape')
      })
      await ctx.close()
    }

    /* ---------- Feuilles de temps : collaborateur ---------- */
    const SC = 'collaborateur · saisie des heures'
    {
      const { ctx, page } = await openAs(browser, states.collab, 'ordinateur')
      await step(SC, 'ordinateur', 'saisie sur n’importe quel projet actif', async () => {
        await page.goto(BASE + '/feuille-de-temps')
        await settle(page)
        await page.getByRole('button', { name: 'Ajouter une ligne' }).first().click()
        const dialog = page.getByRole('dialog', { name: 'Ajouter une ligne' })
        await dialog.getByRole('radio', { name: /^Projet \(sans ticket\)/ }).check({ force: true })
        const options = await readOptions(dialog, 'Projet (facultatif)')
        check(SC, 'ordinateur', 'un collaborateur voit tous les projets actifs (Alpha, Vide, Autre)', ['Alpha', 'Vide', 'Autre'].every((n) => options.some((o) => o.includes(`UX Projet ${n}`))), options.join(' | '))
        await pickOption(dialog, 'Projet (facultatif)', 'UX Projet Autre')
        await dialog.getByRole('button', { name: 'Ajouter la ligne' }).click()
        await dialog.waitFor({ state: 'detached' })
        await typeHours(page, 'UX Projet Autre', 2, '1h')
        check(SC, 'ordinateur', 'saisie sur un projet dont il n’est pas membre : enregistrée (60 minutes)', !!(await until(async () => (await entryMinutes('ux.collab@kwark.education', 'UX Projet Autre', null, DAY(2))) === 60)))
        // Ticket : seulement sa propre demande
        await page.getByRole('button', { name: 'Ajouter une ligne' }).first().click()
        const d2 = page.getByRole('dialog', { name: 'Ajouter une ligne' })
        await d2.getByLabel('Ticket', { exact: true }).fill('Demande du collaborateur')
        const found = d2.getByRole('list', { name: 'Tickets trouvés' })
        await found.waitFor()
        const tickets = await found.getByRole('listitem').allInnerTexts()
        check(SC, 'ordinateur', 'la recherche de ticket ne propose que ses propres demandes', tickets.length === 1 && /Demande du collaborateur/.test(tickets[0]), tickets.join(' | '))
        await found.getByRole('button').first().click()
        await d2.getByRole('button', { name: 'Ajouter la ligne' }).click()
        await d2.waitFor({ state: 'detached' })
        await audit(page, 'feuille de temps remplie', 'collaborateur', 'ordinateur')
      })
      await step(SC, 'ordinateur', 'pas d’accès aux feuilles de l’équipe', async () => {
        await page.goto(BASE + '/feuilles-equipe')
        await settle(page)
        check(SC, 'ordinateur', '/feuilles-equipe renvoie ailleurs', !/\/feuilles-equipe/.test(new URL(page.url()).pathname))
        check(SC, 'ordinateur', 'le menu n’affiche pas « Validation des feuilles »', (await page.getByRole('navigation', { name: 'Menu principal' }).getByText('Validation des feuilles').count()) === 0)
      })
      await ctx.close()
    }
    for (const sizeName of Object.keys(SIZES)) {
      const { ctx, page } = await openAs(browser, states.collab2, sizeName)
      await step('collaborateur · feuille de temps (vide)', sizeName, 'état vide', async () => {
        await page.goto(BASE + '/feuille-de-temps')
        await audit(page, 'feuille de temps (vide)', 'collaborateur', sizeName)
        check('collaborateur · feuille de temps (vide)', sizeName, 'état vide « Aucune ligne cette semaine »', (await page.getByText('Aucune ligne cette semaine').count()) === 1)
      })
      await ctx.close()
    }
    {
      const { ctx, page } = await openAs(browser, states.membre, 'ordinateur')
      await step('membre · feuilles de l’équipe', 'ordinateur', 'accès refusé', async () => {
        await page.goto(BASE + '/feuilles-equipe')
        await settle(page)
        check('membre · feuilles de l’équipe', 'ordinateur', '/feuilles-equipe renvoie ailleurs', !/\/feuilles-equipe/.test(new URL(page.url()).pathname))
      })
      await ctx.close()
    }

    /* ---------- Feuilles de temps : super admin (équipe, filtres, détail, CSV) ---------- */
    const ST = 'admin · feuilles de l’équipe'
    {
      const { ctx, page } = await openAs(browser, states.admin, 'ordinateur')
      const weekRows = await sql(`select te.*, u.email, u.full_name from time_entries te join profiles u on u.id = te.user_id where te.work_date between ${qs(WEEK_FROM)} and ${qs(WEEK_TO)}`)
      const dbTotal = weekRows.reduce((a, r) => a + r.duration_minutes, 0)

      await step('admin · ma feuille de temps', 'ordinateur', 'uniquement ses heures', async () => {
        await page.goto(BASE + '/feuille-de-temps')
        await settle(page)
        check('admin · ma feuille de temps', 'ordinateur', 'ne montre que SES lignes (Administration), pas celles des autres', (await page.getByText('Administration', { exact: true }).count()) >= 1 && (await page.getByText(LONG_LABEL).count()) === 0)
      })

      await step(ST, 'ordinateur', 'page et totaux', async () => {
        await page.goto(BASE + '/feuilles-equipe?vue=heures')
        await settle(page)
        await page.locator('tfoot').waitFor()
        check(ST, 'ordinateur', `total de l’équipe = somme des heures en base (${hoursFr(dbTotal)})`, (await page.locator('tfoot td').last().innerText()).trim() === hoursFr(dbTotal), `${await page.locator('tfoot td').last().innerText()} ≠ ${hoursFr(dbTotal)}`)
        check(ST, 'ordinateur', 'lecture seule : aucun champ de saisie dans le tableau', (await page.locator('table input').count()) === 0)
        check(ST, 'ordinateur', 'le menu affiche « Validation des feuilles »', (await page.getByRole('navigation', { name: 'Menu principal' }).getByText('Validation des feuilles').count()) === 1)
        const marc = page.getByRole('row').filter({ hasText: 'Marc Membre-Test' })
        check(ST, 'ordinateur', 'une ligne par personne : Marc Membre-Test = 17 h + heures saisies pendant le test', (await marc.count()) === 1)
        const memberTotal = weekRows.filter((r) => r.email === 'ux.membre@kwark.education').reduce((a, r) => a + r.duration_minutes, 0)
        check(ST, 'ordinateur', `total de Marc Membre-Test = base (${hoursFr(memberTotal)})`, (await marc.locator('td').last().innerText()).trim() === hoursFr(memberTotal), await marc.locator('td').last().innerText())
        await audit(page, 'feuilles de l’équipe', 'admin', 'ordinateur')
      })

      await step(ST, 'ordinateur', 'filtres', async () => {
        await pickOption(page, 'Personne', 'Marc Membre-Test')
        check(ST, 'ordinateur', 'filtre « Personne » : une seule ligne', (await page.locator('tbody tr').count()) === 1)
        await pickOption(page, 'Personne', 'Toute l’équipe')
        await pickOption(page, 'Projet', 'UX Projet Alpha')
        const names = await page.locator('tbody th').allInnerTexts()
        check(ST, 'ordinateur', 'filtre « Projet » : seules les personnes ayant des heures sur ce projet (Marc, Chloé)', names.length === 2 && names.some((n) => /Marc/.test(n)) && names.some((n) => /Chloé/.test(n)), names.join(' | '))
        await pickOption(page, 'Projet', 'Hors projet')
        const freeNames = await page.locator('tbody th').allInnerTexts()
        const freeEmails = new Set(weekRows.filter((r) => !r.project_id).map((r) => r.email))
        check(ST, 'ordinateur', `filtre « Hors projet » : ${freeEmails.size} personne(s) avec des heures hors projet`, freeNames.length === freeEmails.size, freeNames.join(' | '))
        await pickOption(page, 'Projet', 'Tous les projets')
        await pickOption(page, 'Personne', 'Dana Sans-Demande')
        check(ST, 'ordinateur', 'personne sans heures : ligne « – » et export désactivé', (await page.getByRole('button', { name: 'Exporter en CSV' }).isDisabled()) && (await page.locator('tbody td').first().innerText()).trim() === '–')
        await pickOption(page, 'Personne', 'Toute l’équipe')
      })

      await step(ST, 'ordinateur', 'détail au clic et clavier', async () => {
        const detailBtn = page.getByRole('button', { name: 'Voir le détail de Marc Membre-Test' })
        await detailBtn.focus()
        await page.keyboard.press('Enter')
        const dialog = page.getByRole('dialog', { name: /Détail : Marc Membre-Test/ })
        await dialog.waitFor()
        const text = await dialog.innerText()
        check(ST, 'ordinateur', 'détail : projet, ticket, libellé hors projet et commentaires', /UX Projet Alpha/.test(text) && /Ticket normal/.test(text) && text.includes(LONG_LABEL) && text.includes('Revue; "cadrage" validé'))
        await audit(page, 'détail d’une personne (fenêtre ouverte)', 'admin', 'ordinateur')
        await page.keyboard.press('Escape')
        await dialog.waitFor({ state: 'detached' })
        check(ST, 'ordinateur', 'Échap ferme le détail et le focus revient sur la personne', await detailBtn.evaluate((el) => el === document.activeElement))
      })

      await step(ST, 'ordinateur', 'export CSV', async () => {
        const exportFile = async () => {
          const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter en CSV' }).click()])
          const buf = await readFile(await download.path())
          return { name: download.suggestedFilename(), buf }
        }
        const { name, buf } = await exportFile()
        check(ST, 'ordinateur', 'nom du fichier : feuilles-de-temps_<lundi>_au_<dimanche>.csv', name === `feuilles-de-temps_${WEEK_FROM}_au_${WEEK_TO}.csv`, name)
        check(ST, 'ordinateur', 'encodage UTF-8 avec BOM (EF BB BF)', buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf)
        const text = buf.toString('utf8').replace(/^\uFEFF/, '')
        const table = parseCsv(text)
        check(ST, 'ordinateur', 'séparateur point-virgule et colonnes demandées', table[0].join(';') === 'Personne;E-mail;Date;Projet;Ticket;Libellé;Durée (h);Commentaire', table[0].join(';'))
        check(ST, 'ordinateur', 'fins de ligne Windows (\\r\\n)', text.includes('\r\n') && !/[^\r]\n/.test(text.replace(/"[^"]*"/g, '')))
        check(ST, 'ordinateur', `${weekRows.length} lignes de données = les heures de la base`, table.length - 1 === weekRows.length, `${table.length - 1} ≠ ${weekRows.length}`)
        const sumMin = table.slice(1).reduce((a, r) => a + Math.round(Number(r[6].replace(',', '.')) * 60), 0)
        check(ST, 'ordinateur', 'la somme des durées du fichier = total en base', sumMin === dbTotal, `${sumMin} ≠ ${dbTotal}`)
        check(ST, 'ordinateur', 'durées avec virgule décimale (Excel FR) : « 1,5 »', table.slice(1).some((r) => r[6] === '1,5'))
        const revue = table.slice(1).find((r) => r[7] === 'Revue; "cadrage" validé')
        check(ST, 'ordinateur', 'commentaire avec « ; » et guillemets : relu à l’identique', !!revue && revue[0] === 'Marc Membre-Test' && revue[1] === 'ux.membre@kwark.education' && revue[2] === DAY(1) && revue[3] === 'UX Projet Alpha')
        const formule = table.slice(1).find((r) => r[5] === LONG_LABEL)
        check(ST, 'ordinateur', 'une « formule » (=1+1) est neutralisée avec une apostrophe', !!formule && formule[7] === "'=1+1 attention" && formule[3] === 'Hors projet')
        const ticketLine = table.slice(1).find((r) => r[4].endsWith('Ticket normal'))
        check(ST, 'ordinateur', 'colonne Ticket : « #numéro – titre »', !!ticketLine && /^#\d+ – Ticket normal$/.test(ticketLine[4]), ticketLine?.[4])
        await shot(page, 'admin-export-csv-ordinateur')

        // Filtres respectés par l'export
        await pickOption(page, 'Personne', 'Chloé Collab-Test')
        const one = parseCsv((await exportFile()).buf.toString('utf8').replace(/^\uFEFF/, ''))
        const expectedCollab = weekRows.filter((r) => r.email === 'ux.collab@kwark.education').length
        check(ST, 'ordinateur', `export filtré par personne : ${expectedCollab} lignes, toutes à Chloé`, one.length - 1 === expectedCollab && one.slice(1).every((r) => r[0] === 'Chloé Collab-Test'), `${one.length - 1} lignes`)
        await pickOption(page, 'Personne', 'Toute l’équipe')
        await pickOption(page, 'Projet', 'Hors projet')
        const free = parseCsv((await exportFile()).buf.toString('utf8').replace(/^\uFEFF/, ''))
        const expectedFree = weekRows.filter((r) => !r.project_id).length
        check(ST, 'ordinateur', `export filtré sur « Hors projet » : ${expectedFree} lignes, toutes hors projet`, free.length - 1 === expectedFree && free.slice(1).every((r) => r[3] === 'Hors projet' && r[5] !== ''), `${free.length - 1} lignes`)
        await pickOption(page, 'Projet', 'UX Projet Alpha')
        await pickOption(page, 'Personne', 'Marc Membre-Test')
        const both = parseCsv((await exportFile()).buf.toString('utf8').replace(/^\uFEFF/, ''))
        const expectedBoth = weekRows.filter((r) => r.email === 'ux.membre@kwark.education' && r.project_id === data.alpha).length
        check(ST, 'ordinateur', `export filtré personne + projet : ${expectedBoth} lignes`, both.length - 1 === expectedBoth && both.slice(1).every((r) => r[0] === 'Marc Membre-Test' && r[3] === 'UX Projet Alpha'), `${both.length - 1} lignes`)
      })
      await ctx.close()
    }
    for (const sizeName of ['tablette', 'mobile']) {
      const { ctx, page } = await openAs(browser, states.admin, sizeName)
      await step(ST, sizeName, 'page', async () => {
        await page.goto(BASE + '/feuilles-equipe?vue=heures')
        await page.locator('tfoot').waitFor()
        await audit(page, 'feuilles de l’équipe', 'admin', sizeName)
        await page.getByRole('button', { name: 'Voir le détail de Marc Membre-Test' }).click()
        await page.getByRole('dialog', { name: /Détail : Marc/ }).waitFor()
        await audit(page, 'détail d’une personne (fenêtre ouverte)', 'admin', sizeName)
        await page.keyboard.press('Escape')
      })
      await ctx.close()
    }
    {
      // Erreur réseau et chargement des feuilles de l'équipe
      const { ctx, page } = await openAs(browser, states.admin, 'ordinateur')
      await step(ST, 'ordinateur', 'erreur réseau', async () => {
        await page.route('**/rest/v1/time_entries*', (route) => route.abort('failed'))
        await page.goto(BASE + '/feuilles-equipe?vue=heures')
        await page.getByRole('button', { name: 'Réessayer' }).waitFor()
        check(ST, 'ordinateur', 'erreur réseau : message en français + « Réessayer »', /Impossible|connexion|serveur/i.test(await page.getByRole('alert').first().innerText()))
        await page.unroute('**/rest/v1/time_entries*')
        await page.getByRole('button', { name: 'Réessayer' }).click()
        await page.locator('tfoot').waitFor()
        check(ST, 'ordinateur', '« Réessayer » recharge le tableau', (await page.locator('tbody tr').count()) > 0)
      })
      await ctx.close()
    }

    /* ---------- Menu mobile et tablette ---------- */
    for (const sizeName of ['tablette', 'mobile']) {
      const { ctx, page } = await openAs(browser, states.membre, sizeName)
      await step('menu latéral', sizeName, 'tiroir', async () => {
        await page.goto(BASE + '/projets')
        await settle(page)
        const burger = page.getByRole('button', { name: 'Ouvrir le menu' })
        check('menu latéral', sizeName, 'bouton « Ouvrir le menu » visible', await burger.isVisible())
        await burger.click()
        const nav = page.getByRole('navigation', { name: 'Menu principal' })
        await nav.waitFor()
        await shot(page, `membre-menu-ouvert-${sizeName}`)
        await audit(page, 'menu ouvert', 'membre', sizeName, { capture: false })
        await page.keyboard.press('Escape')
        await wait(300)
        check('menu latéral', sizeName, 'Échap ferme le menu', (await nav.count()) === 0 || !(await nav.isVisible()))
        check('menu latéral', sizeName, 'le focus revient sur « Ouvrir le menu »', await burger.evaluate((el) => el === document.activeElement))
      })
      // Fenêtre « Nouveau ticket » sur petit écran
      await step('fenêtres sur petit écran', sizeName, 'fenêtre', async () => {
        await page.goto(BASE + `/projets/${data.alpha}?vue=backlog`)
        await settle(page)
        await page.getByRole('button', { name: /Nouveau ticket/ }).click()
        const dialog = page.getByRole('dialog', { name: 'Nouveau ticket' })
        await dialog.waitFor()
        await dialog.getByLabel('Titre').pressSequentially('Un titre de soixante caractères exactement, avec des accents é', { delay: 2 })
        await audit(page, 'nouveau ticket (fenêtre)', 'membre', sizeName)
        const box = await dialog.boundingBox()
        check('fenêtres sur petit écran', sizeName, 'la fenêtre reste dans l’écran', box.x >= 0 && box.x + box.width <= SIZES[sizeName].width + 1, `x=${box.x} largeur=${box.width}`)
        await page.keyboard.press('Escape')
      })
      await ctx.close()
    }

    /* ---------- États : chargement et erreur réseau ---------- */
    {
      const { ctx, page } = await openAs(browser, states.membre, 'ordinateur')
      await step('états · chargement', 'ordinateur', 'loader', async () => {
        await page.route('**/rest/v1/projects*', async (r) => { await wait(1800); await r.continue().catch(() => {}) })
        const nav = page.goto(BASE + '/projets')
        const loader = page.getByRole('status').filter({ hasText: /Chargement des projets/ })
        await loader.waitFor({ timeout: 8000 }).catch(() => {})
        check('états · chargement', 'ordinateur', 'indicateur « Chargement des projets… » pendant l’attente', (await loader.count()) === 1)
        await shot(page, 'membre-projets-chargement-ordinateur')
        await nav
        await page.unrouteAll({ behavior: 'ignoreErrors' })
      })
      await step('états · erreur réseau', 'ordinateur', 'erreur', async () => {
        await page.route('**/rest/v1/projects*', (r) => r.abort())
        await page.goto(BASE + '/projets')
        await settle(page)
        const alert = await page.getByRole('alert').first().innerText().catch(() => '')
        check('états · erreur réseau', 'ordinateur', 'serveur injoignable : message clair en français', /impossible|connexion|réessay/i.test(alert), alert.slice(0, 140))
        check('états · erreur réseau', 'ordinateur', 'bouton « Réessayer » présent', (await page.getByRole('button', { name: 'Réessayer' }).count()) === 1)
        await shot(page, 'membre-projets-erreur-reseau-ordinateur')
        await page.unrouteAll({ behavior: 'ignoreErrors' })
        await page.getByRole('button', { name: 'Réessayer' }).click()
        await settle(page)
        check('états · erreur réseau', 'ordinateur', '« Réessayer » recharge la liste', (await page.getByRole('heading', { name: 'UX Projet Alpha' }).count()) === 1)
      })
      await step('états · projet vide', 'ordinateur', 'liste vide', async () => {
        await page.goto(BASE + `/projets/${data.vide}?vue=backlog`)
        await settle(page)
        check('états · projet vide', 'ordinateur', 'projet sans ticket : état vide expliqué', /aucun ticket|premier ticket/i.test(await page.locator('main').innerText()))
      })
      await ctx.close()
    }

    /* ---------- Temps réel : cloche (deux fenêtres) ---------- */
    {
      const { ctx, page } = await openAs(browser, states.admin, 'ordinateur')
      const visitor = await openAs(browser, undefined, 'ordinateur')
      await step('cloche · temps réel', 'ordinateur', 'notification', async () => {
        await page.goto(BASE + '/tickets')
        await settle(page)
        const bell = page.getByRole('button', { name: /Notifications/ })
        const before = (await bell.getAttribute('aria-label')) ?? ''
        await visitor.page.goto(BASE + '/helpdesk')
        await visitor.page.getByLabel('Projet concerné', { exact: true }).waitFor({ timeout: 15000 })
        await pickOption(visitor.page, 'Projet concerné', 'UX Projet Alpha')
        await visitor.page.getByLabel('Votre nom').fill('Visiteur Cloche')
        await visitor.page.getByLabel('Votre adresse e-mail').fill('visiteur.cloche.ux@exemple.fr')
        await visitor.page.getByLabel('Titre de la demande').fill('Demande pour tester la cloche')
        await visitor.page.getByLabel(/J.accepte que mes données/).check()
        await visitor.page.getByRole('button', { name: 'Envoyer ma demande' }).click()
        await visitor.page.getByText('Votre demande a bien été envoyée').waitFor({ timeout: 25000 })
        await page.waitForFunction((b) => document.querySelector('button[aria-label*="Notifications"]')?.getAttribute('aria-label') !== b, before, { timeout: 15000 })
        const after = await bell.getAttribute('aria-label')
        check('cloche · temps réel', 'ordinateur', 'le compteur de la cloche change sans recharger', after !== before, `${before} → ${after}`)
        await bell.click()
        await page.getByRole('button', { name: 'Tout marquer comme lu' }).waitFor()
        await shot(page, 'admin-cloche-ouverte-ordinateur')
        await audit(page, 'cloche ouverte', 'admin', 'ordinateur', { capture: false, overlap: false })
        await page.keyboard.press('Escape')
        await page.getByRole('button', { name: /Notifications/ }).click()
        await page.getByRole('button', { name: 'Tout marquer comme lu' }).click()
        await wait(600)
        check('cloche · temps réel', 'ordinateur', '« Tout marquer comme lu » remet le compteur à zéro', /aucune|0/.test((await bell.getAttribute('aria-label')) ?? '') || !/\d+ non/.test((await bell.getAttribute('aria-label')) ?? ''), await bell.getAttribute('aria-label'))
      })
      await visitor.ctx.close()
      await ctx.close()
    }
    } // fin du test complet (ignoré avec UX_ONLY)

    if (!ONLY || ONLY === 'tableau-de-bord') await dashboardTests(browser, states, data)
  } finally {
    if (browser) await browser.close().catch(() => {})
    if (server) server.kill()
    log('🧹 Suppression de TOUS les comptes et données de test…')
    try {
      await cleanup()
      // Journal d'e-mails : seulement les lignes créées pendant ce passage, vers les adresses fictives du test.
      await sql(`delete from email_logs where created_at >= '${debut}' and (to_email like '%@exemple.fr' or to_email like '%@exemple-long.fr')`)
      const users = await sql(`select email from auth.users order by email`)
      const leftovers = await sql(`select (select count(*) from projects where name like 'UX %') p, (select count(*) from auth.users where email like 'ux.%') u`)
      const real = users.map((u) => u.email)
      log(`   Comptes restants : ${real.join(', ')}`)
      check('nettoyage', '-', 'plus aucun compte ni projet de test (ux.* / UX *)', Number(leftovers[0].p) === 0 && Number(leftovers[0].u) === 0, JSON.stringify(leftovers[0]))
    } catch (e) {
      check('nettoyage', '-', 'suppression des données de test', false, e.message.slice(0, 200))
    }
  }

  const failed = results.filter((r) => !r.ok)
  log(`\n${results.length - failed.length}/${results.length} vérifications réussies en ${Math.round((Date.now() - started) / 1000)} s`)
  if (process.env.UX_RESULTS) await writeFile(process.env.UX_RESULTS, JSON.stringify(results, null, 1))
  if (failed.length) {
    log(`\n❌ ${failed.length} problème(s) :`)
    for (const r of failed) log(` - [${r.screen} · ${r.size}] ${r.label}${r.detail ? ' — ' + r.detail : ''}`)
    process.exit(1)
  }
  log('✅ Test UX/UI : tout passe.')
}

// Quoi qu'il arrive (erreur imprévue, Ctrl+C), on supprime les comptes et données de test avant de quitter.
let exiting = false
async function emergency(reason, code) {
  if (exiting) return
  exiting = true
  console.error(`💥 Le test s’est arrêté : ${reason}\n🧹 Suppression des données de test…`)
  await cleanup().catch((e) => console.error('   nettoyage impossible :', e.message))
  process.exit(code)
}
process.on('uncaughtException', (e) => void emergency(e?.message ?? String(e), 2))
process.on('unhandledRejection', (e) => void emergency(e?.message ?? String(e), 2))
process.on('SIGINT', () => void emergency('interrompu (Ctrl+C)', 130))
process.on('SIGTERM', () => void emergency('interrompu', 143))

main().catch((e) => emergency(e?.stack ?? String(e), 2))
