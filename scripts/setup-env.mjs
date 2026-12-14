#!/usr/bin/env node
// Crée le fichier .env en posant deux questions (pour ne pas avoir à le créer à la main).
// Usage : npm run setup
import { existsSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { stdin as input, stdout as output } from 'node:process'

const rl = createInterface({ input })
const lines = rl[Symbol.asyncIterator]()
async function ask(question) {
  output.write(question)
  const { value, done } = await lines.next()
  if (done) {
    console.log('\nSaisie interrompue : rien n’a été modifié.')
    process.exit(1)
  }
  return value
}

console.log('\nConfiguration de Cockpit Kwark')
console.log('Les deux valeurs se trouvent dans Supabase, bouton « Connect » en haut de la page du projet')
console.log('(ou Project Settings → Data API pour l’URL, Project Settings → API Keys pour la clé).\n')

if (existsSync('.env')) {
  const answer = (await ask('Un fichier .env existe déjà. Le remplacer ? (o/n) ')).trim().toLowerCase()
  if (answer !== 'o' && answer !== 'oui') {
    console.log('Rien n’a été modifié.')
    rl.close()
    process.exit(0)
  }
}

let url = ''
while (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(url)) {
  if (url) console.log('❌ L’URL doit ressembler à https://xxxxxxxx.supabase.co')
  url = (await ask('1/2  Colle l’URL du projet (Project URL) : ')).trim().replace(/\/$/, '')
}

let key = ''
while (true) {
  key = (await ask('2/2  Colle la clé publique (publishable key, commence par sb_publishable_) : ')).trim()
  if (key.startsWith('sb_secret_') || key.includes('service_role')) {
    console.log('❌ C’est la clé SECRÈTE : elle ne doit jamais aller dans l’application. Colle la clé « publishable ».')
    continue
  }
  if (key.startsWith('sb_publishable_') || key.startsWith('eyJ')) break
  console.log('❌ Cette clé ne ressemble pas à une clé publishable (sb_publishable_…).')
}
rl.close()

writeFileSync('.env', `VITE_SUPABASE_URL=${url}\nVITE_SUPABASE_ANON_KEY=${key}\n`)
console.log('\n✅ Fichier .env créé. Lance maintenant : npm run dev')
