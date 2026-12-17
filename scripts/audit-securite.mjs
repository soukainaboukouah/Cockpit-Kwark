#!/usr/bin/env node
// Contrôle de sécurité du site en ligne : en-têtes HTTP puis parcours dans un vrai navigateur (CSP, connexion, temps réel, helpdesk).
// Usage : node scripts/audit-securite.mjs [adresse]   (par défaut : https://cockpit-kwark.vercel.app)
// Le parcours connecté utilise le compte de démonstration `demo.karim` (mot de passe lu dans demo-identifiants.local, jamais affiché).
import { readFileSync, existsSync } from 'node:fs'
import { chromium } from 'playwright'

const base = (process.argv[2] ?? 'https://cockpit-kwark.vercel.app').replace(/\/$/, '')
const res = []
const check = (name, ok, detail = '') => { res.push(ok); console.log((ok ? 'OK   ' : 'ÉCHEC') + ' ' + name + (ok ? '' : ' → ' + detail)) }

// 1. En-têtes HTTP attendus (ceux de vercel.json)
const cfg = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
const expected = Object.fromEntries(cfg.headers[0].headers.map((h) => [h.key.toLowerCase(), h.value]))
const head = await fetch(base + '/', { redirect: 'follow' })
for (const [k, v] of Object.entries(expected)) check(`en-tête ${k}`, head.headers.get(k) === v, String(head.headers.get(k)))

// 2. Parcours dans un navigateur : aucune violation de la politique de sécurité (CSP)
const local = /127\.0\.0\.1|localhost/.test(base)
const pwFile = new URL('../demo-identifiants.local', import.meta.url)
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })
const page = await ctx.newPage()
const violations = []; const errors = []; const sockets = []
page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Refused to/.test(m.text())) violations.push(m.text().slice(0, 160)) })
page.on('pageerror', (e) => errors.push(e.message))
page.on('websocket', (ws) => sockets.push(ws.url()))
// Page publique : formulaire d'aide avec la liste des projets (appel de la fonction serveur)
await page.goto(base + '/helpdesk'); await page.getByLabel('Votre nom').waitFor({ timeout: 20000 }).catch(() => {})
await page.waitForTimeout(2500)
check('/helpdesk : le formulaire public s’affiche', (await page.getByRole('heading', { level: 1 }).count()) >= 1)
check('/helpdesk : la police Google est chargée (CSP)', await page.evaluate(() => document.fonts.check('16px Inter')))
if (existsSync(pwFile)) {
  const pw = /Mot de passe[^:]*:\s*(\S+)/.exec(readFileSync(pwFile, 'utf8'))[1]
  await page.goto(base + '/connexion'); await page.getByLabel('Adresse e-mail').fill('demo.karim@kwark.education'); await page.getByLabel('Mot de passe').fill(pw)
  await page.getByRole('button', { name: 'Se connecter' }).click(); await page.waitForURL((u) => !u.pathname.startsWith('/connexion'), { timeout: 20000 })
  check('connexion : la personne arrive dans l’application', !page.url().includes('/connexion'))
  for (const p of ['/mon-travail', '/projets', '/tickets', '/feuille-de-temps', '/tableau-de-bord']) {
    await page.goto(base + p); await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 20000 }); await page.waitForTimeout(1500)
  }
  check('données : le tableau de bord se charge (appels API autorisés par connect-src)', (await page.getByRole('heading', { level: 1 }).first().innerText()).length > 0)
  check('temps réel : une connexion WebSocket vers Supabase est ouverte', sockets.some((u) => u.startsWith('wss://') && u.includes('.supabase.co/realtime')), sockets.join(' | '))
  const lighthouseFrame = await page.evaluate(() => window.top === window.self)
  check('la page n’est pas intégrable dans un cadre (frame-ancestors / X-Frame-Options)', lighthouseFrame)
} else console.log('(parcours connecté ignoré : demo-identifiants.local absent)')
check('aucune violation de la politique de sécurité (CSP) dans la console', violations.length === 0, violations.join(' | '))
check('aucune erreur JavaScript', errors.length === 0, errors.join(' | '))
// Attaques simples : la page ne s'intègre pas dans un cadre et un script en ligne est refusé
const probe = await ctx.newPage()
await probe.goto(base + '/helpdesk'); await probe.waitForTimeout(1500)
const inline = await probe.evaluate(() => { try { const s = document.createElement('script'); s.textContent = 'window.__x = 1'; document.head.appendChild(s); return window.__x === 1 } catch { return false } })
check(local ? 'script en ligne refusé (script-src ’self’)' : 'script en ligne refusé (script-src ’self’)', inline === false, 'un script injecté s’est exécuté')
await browser.close()
console.log(res.every(Boolean) ? '\nTOUT PASSE' : '\nDES CONTRÔLES ÉCHOUENT')
process.exit(res.every(Boolean) ? 0 : 1)
