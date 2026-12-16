#!/usr/bin/env node
// Lance les tests ciblés par lot, un par un (npm run test:ux:lots, ou npm run test:ux:lots -- lotA).
// Prérequis : npm run seed:demo (comptes de démonstration), variables SUPABASE_* dans l'environnement.
import { readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const dir = fileURLToPath(new URL('.', import.meta.url))
const wanted = process.argv.slice(2)
const files = readdirSync(dir).filter((f) => /^lot.*\.mjs$/.test(f) && (wanted.length === 0 || wanted.some((w) => f.startsWith(w)))).sort()
let failed = 0
for (const f of files) {
  console.log(`\n=== ${f} ===`)
  const r = spawnSync('node', [dir + f], { stdio: 'inherit', env: process.env })
  if (r.status !== 0) failed++
}
console.log(failed ? `\n❌ ${failed} test(s) en échec` : `\n✅ ${files.length} test(s) réussis`)
process.exit(failed ? 1 : 0)
