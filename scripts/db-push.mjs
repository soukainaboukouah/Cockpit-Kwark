#!/usr/bin/env node
// Applique les migrations de supabase/migrations au projet Supabase distant
// via l'API de gestion Supabase (HTTPS), sans connexion Postgres directe.
//
// Les migrations appliquées sont inscrites dans supabase_migrations.schema_migrations,
// la même table d'historique que celle utilisée par `supabase db push` :
// les deux méthodes restent donc compatibles.
//
// Usage :
//   npm run db:push            -> applique les migrations manquantes
//   npm run db:push -- --dry-run -> affiche ce qui serait appliqué
//
// Variables requises (dans l'environnement ou le fichier .env) :
//   SUPABASE_PROJECT_REF, SUPABASE_ACCESS_TOKEN

import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'

const ref = process.env.SUPABASE_PROJECT_REF
const token = process.env.SUPABASE_ACCESS_TOKEN
const dryRun = process.argv.includes('--dry-run')

if (!ref || !token) {
  console.error('❌ SUPABASE_PROJECT_REF et SUPABASE_ACCESS_TOKEN doivent être définis.')
  process.exit(1)
}

const migrationsDir = path.resolve('supabase/migrations')

async function runSql(query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`HTTP ${res.status} : ${text}`)
  return text ? JSON.parse(text) : []
}

const quote = (s) => `'${String(s).replaceAll("'", "''")}'`

// Même structure que celle créée par la Supabase CLI.
await runSql(`
  create schema if not exists supabase_migrations;
  create table if not exists supabase_migrations.schema_migrations (
    version text not null primary key,
    statements text[],
    name text
  );
`)

const applied = new Set(
  (await runSql('select version from supabase_migrations.schema_migrations')).map((r) => r.version),
)

const files = (await readdir(migrationsDir)).filter((f) => /^\d+_.+\.sql$/.test(f)).sort()
const pending = files.filter((f) => !applied.has(f.split('_')[0]))

if (pending.length === 0) {
  console.log('✅ Base à jour : aucune migration à appliquer.')
  process.exit(0)
}

for (const file of pending) {
  const [version, ...rest] = file.replace(/\.sql$/, '').split('_')
  const name = rest.join('_')
  if (dryRun) {
    console.log(`• À appliquer : ${file}`)
    continue
  }
  const sql = await readFile(path.join(migrationsDir, file), 'utf8')
  process.stdout.write(`→ ${file} ... `)
  try {
    await runSql(`begin;
${sql}
;
insert into supabase_migrations.schema_migrations (version, name, statements)
values (${quote(version)}, ${quote(name)}, array[${quote(sql)}]);
commit;`)
    console.log('ok')
  } catch (err) {
    console.log('échec')
    console.error(`❌ La migration ${file} a échoué (rien n'a été appliqué pour elle) :\n${err.message}`)
    process.exit(1)
  }
}
console.log(dryRun ? '(simulation, rien appliqué)' : '✅ Migrations appliquées.')
