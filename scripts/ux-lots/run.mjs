#!/usr/bin/env node
// Lance les tests ciblés par lot, un par un (npm run test:ux:lots, ou npm run test:ux:lots -- lotA).
// Prérequis : npm run seed:demo (comptes de démonstration), variables SUPABASE_* dans l'environnement.
import { readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { sql } from './lib.mjs'

const dir = fileURLToPath(new URL('.', import.meta.url))
const wanted = process.argv.slice(2)
const files = readdirSync(dir).filter((f) => /^lot.*\.mjs$/.test(f) && (wanted.length === 0 || wanted.some((w) => f.startsWith(w)))).sort()
let failed = 0
for (const f of files) {
  console.log(`\n=== ${f} ===`)
  const r = spawnSync('node', [dir + f], { stdio: 'inherit', env: process.env })
  if (r.status !== 0) failed++
  // Le serveur du test précédent libère son port (et celui du rechargement à chaud) : on lui laisse quelques secondes.
  await new Promise((resolve) => setTimeout(resolve, 4000))
}
// Les tests modifient des tickets de démonstration puis les remettent en l'état : on efface aussi les lignes d'historique qu'ils ont créées.
await sql(`delete from public.ticket_events e using public.tickets t, public.projects p, public.profiles u where e.ticket_id = t.id and t.project_id = p.id and u.id = p.created_by and u.email like 'demo.%' and e.kind <> 'cree'`).catch(() => {})
console.log(failed ? `\n❌ ${failed} test(s) en échec` : `\n✅ ${files.length} test(s) réussis`)
process.exit(failed ? 1 : 0)
