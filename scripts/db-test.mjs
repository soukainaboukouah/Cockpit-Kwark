#!/usr/bin/env node
// Lance les tests SQL de supabase/tests sur le projet Supabase distant (via l'API HTTPS).
// Chaque test se termine par une exception volontaire « RESULTATS_TESTS » :
// tout ce qu'il a créé est donc annulé, rien n'est conservé en base.
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'

const ref = process.env.SUPABASE_PROJECT_REF
const token = process.env.SUPABASE_ACCESS_TOKEN
if (!ref || !token) {
  console.error('❌ SUPABASE_PROJECT_REF et SUPABASE_ACCESS_TOKEN doivent être définis.')
  process.exit(1)
}

const dir = path.resolve('supabase/tests')
const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()
let failed = false

for (const file of files) {
  const query = await readFile(path.join(dir, file), 'utf8')
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  })
  const text = await res.text()
  let message = text
  try {
    message = JSON.parse(text).message ?? text
  } catch {
    /* texte brut */
  }
  console.log(`\n=== ${file} ===`)
  const match = /RESULTATS_TESTS \((\d+) erreur/.exec(message)
  if (!match) {
    console.log(`❌ Le test n'a pas pu s'exécuter :\n${message}`)
    failed = true
    continue
  }
  console.log(message.slice(message.indexOf('RESULTATS_TESTS')).replace(/\\n/g, '\n'))
  if (match[1] !== '0') failed = true
}
process.exit(failed ? 1 : 0)
