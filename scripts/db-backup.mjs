#!/usr/bin/env node
// Sauvegarde logique des données du projet Supabase, via l'API de gestion (HTTPS).
// (Un `pg_dump` est impossible ici : l'environnement cloud n'autorise pas la connexion Postgres directe.)
//
// Ce que contient une sauvegarde (dossier backups/AAAA-MM-JJ_HHMMSS/, ignoré par Git) :
//   - donnees.sql      : une instruction INSERT par table du schéma public (rejouable)
//   - <table>.csv      : un CSV par table (séparateur « ; », UTF-8 avec BOM, ouvrable dans Excel)
//   - manifeste.json   : nombre de lignes par table + migrations appliquées
//
// Le SCHÉMA n'est pas dans la sauvegarde : il est déjà versionné dans supabase/migrations/.
// Les mots de passe (schéma auth) ne sont JAMAIS exportés.
//
// Usage :
//   npm run db:backup
//
// Variables requises (dans l'environnement ou le fichier .env) :
//   SUPABASE_PROJECT_REF, SUPABASE_ACCESS_TOKEN

import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const ref = process.env.SUPABASE_PROJECT_REF
const token = process.env.SUPABASE_ACCESS_TOKEN

if (!ref || !token) {
  console.error('❌ SUPABASE_PROJECT_REF et SUPABASE_ACCESS_TOKEN doivent être définis.')
  process.exit(1)
}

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

const ident = (s) => `"${String(s).replaceAll('"', '""')}"`
const literal = (s) => `'${String(s).replaceAll("'", "''")}'`

// Valeur → cellule CSV : « ; » comme séparateur, apostrophe devant = + - @ (injection de formules).
function csvCell(value) {
  if (value === null || value === undefined) return ''
  let s = typeof value === 'object' ? JSON.stringify(value) : String(value)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[";\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

function toCsv(rows) {
  if (rows.length === 0) return ''
  const cols = Object.keys(rows[0])
  const lines = [cols.map(csvCell).join(';')]
  for (const row of rows) lines.push(cols.map((c) => csvCell(row[c])).join(';'))
  return `﻿${lines.join('\r\n')}\r\n`
}

const now = new Date()
const pad = (n) => String(n).padStart(2, '0')
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
const dir = path.resolve('backups', stamp)
await mkdir(dir, { recursive: true })

const tables = (
  await runSql(`
    select table_name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
    order by table_name`)
).map((r) => r.table_name)

const migrations = (
  await runSql(`select version, name from supabase_migrations.schema_migrations order by version`).catch(
    () => [],
  )
).map((r) => `${r.version}${r.name ? `_${r.name}` : ''}`)

const sqlParts = [
  `-- Sauvegarde Cockpit Kwark du ${now.toISOString()} (projet ${ref})`,
  `-- Pour restaurer : appliquer d'abord les migrations (schéma), puis rejouer ce fichier`,
  `-- sur des tables vides, dans une transaction. Les clés étrangères sont vérifiées à la fin.`,
  `begin;`,
  `set constraints all deferred;`,
]
const manifest = { projet: ref, date: now.toISOString(), migrations, tables: {} }

for (const table of tables) {
  const [{ j }] = await runSql(`select coalesce(json_agg(t), '[]'::json) as j from public.${ident(table)} t`)
  const rows = Array.isArray(j) ? j : JSON.parse(j)
  manifest.tables[table] = rows.length
  if (rows.length > 0) {
    sqlParts.push(
      `insert into public.${ident(table)} select * from json_populate_recordset(null::public.${ident(table)}, ${literal(JSON.stringify(rows))}::json);`,
    )
    await writeFile(path.join(dir, `${table}.csv`), toCsv(rows), 'utf8')
  }
  console.log(`  ${table.padEnd(28)} ${String(rows.length).padStart(6)} ligne(s)`)
}
sqlParts.push('commit;')

await writeFile(path.join(dir, 'donnees.sql'), `${sqlParts.join('\n')}\n`, 'utf8')
await writeFile(path.join(dir, 'manifeste.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')

const total = Object.values(manifest.tables).reduce((a, b) => a + b, 0)
console.log(`\n✅ Sauvegarde écrite dans backups/${stamp}/ (${tables.length} tables, ${total} lignes).`)
console.log('   Ce dossier est ignoré par Git : il contient des données personnelles, ne le publie jamais.')
