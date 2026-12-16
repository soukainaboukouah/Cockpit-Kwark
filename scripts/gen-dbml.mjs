#!/usr/bin/env node
// Génère docs/schema.dbml à partir du schéma RÉEL de la base (tables, colonnes, clés, énumérations).
// À relancer après chaque migration : npm run docs:schema
// Le fichier s'importe dans https://dbdiagram.io (Import → DBML) pour obtenir le diagramme.
//
// Variables requises : SUPABASE_PROJECT_REF, SUPABASE_ACCESS_TOKEN.

import { writeFile } from 'node:fs/promises'

const ref = process.env.SUPABASE_PROJECT_REF
const token = process.env.SUPABASE_ACCESS_TOKEN
if (!ref || !token) {
  console.error('❌ SUPABASE_PROJECT_REF et SUPABASE_ACCESS_TOKEN doivent être définis.')
  process.exit(1)
}

const QUERY = `
select json_build_object(
 'tables', (select json_agg(json_build_object('t', c.relname, 'rls', c.relrowsecurity, 'comment', obj_description(c.oid),
   'cols', (select json_agg(json_build_object('n', a.attname, 'type', format_type(a.atttypid, a.atttypmod), 'nn', a.attnotnull, 'def', pg_get_expr(d.adbin, d.adrelid)) order by a.attnum)
            from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
            where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped)) order by c.relname)
   from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'),
 'pks', (select json_agg(json_build_object('t', conrelid::regclass::text, 'cols', (select json_agg(a.attname) from pg_attribute a where a.attrelid = conrelid and a.attnum = any(conkey))))
   from pg_constraint where contype = 'p' and connamespace = 'public'::regnamespace),
 'uniques', (select json_agg(json_build_object('t', conrelid::regclass::text, 'cols', (select json_agg(a.attname) from pg_attribute a where a.attrelid = conrelid and a.attnum = any(conkey))))
   from pg_constraint where contype = 'u' and connamespace = 'public'::regnamespace),
 'fks', (select json_agg(json_build_object('t', conrelid::regclass::text, 'col', (select a.attname from pg_attribute a where a.attrelid = conrelid and a.attnum = conkey[1]),
   'rt', confrelid::regclass::text, 'rcol', (select a.attname from pg_attribute a where a.attrelid = confrelid and a.attnum = confkey[1]), 'del', confdeltype))
   from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace),
 'enums', (select json_agg(json_build_object('n', t.typname, 'v', (select json_agg(e.enumlabel order by e.enumsortorder) from pg_enum e where e.enumtypid = t.oid)))
   from pg_type t where t.typtype = 'e' and t.typnamespace = 'public'::regnamespace)
) as j`

const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query: QUERY }),
})
const text = await res.text()
if (!res.ok) {
  console.error(`❌ HTTP ${res.status} : ${text}`)
  process.exit(1)
}
const d = JSON.parse(text)[0].j

const enumNames = new Set((d.enums ?? []).map((e) => e.n))
const pk = new Map((d.pks ?? []).map((p) => [p.t.replace(/^public\./, ''), p.cols]))
const uniques = (d.uniques ?? []).map((u) => ({ ...u, t: u.t.replace(/^public\./, '') }))
const onDelete = { c: 'cascade', n: 'set null', r: 'restrict', a: 'no action', d: 'set default' }
const q = (s) => `'${String(s).replaceAll("'", "\\'").replaceAll('\n', ' ')}'`

const out = []
out.push('// Cockpit Kwark — schéma de la base (généré par `npm run docs:schema`, ne pas modifier à la main).')
out.push('// Import : https://dbdiagram.io → Import → DBML. Les règles d\'accès (RLS) sont décrites dans docs/data-model.md.')
out.push('// Les tables « auth.* » (comptes Supabase) ne sont pas dessinées : profiles.id = auth.users.id.')
out.push('')
for (const e of d.enums ?? []) {
  out.push(`Enum ${e.n} {`)
  for (const v of e.v) out.push(`  ${v}`)
  out.push('}', '')
}
for (const t of d.tables) {
  out.push(`Table ${t.t} {`)
  const pkCols = pk.get(t.t) ?? []
  for (const c of t.cols) {
    const type = enumNames.has(c.type.replace(/^public\./, '')) ? c.type.replace(/^public\./, '') : c.type.replace(/ with(out)? time zone/, (m) => (m.includes('out') ? '' : 'tz')).replaceAll(' ', '_')
    const attrs = []
    if (pkCols.length === 1 && pkCols[0] === c.n) attrs.push('pk')
    if (c.nn && !attrs.includes('pk')) attrs.push('not null')
    if (c.def) attrs.push(`default: ${q(c.def)}`)
    out.push(`  ${c.n} ${type}${attrs.length ? ` [${attrs.join(', ')}]` : ''}`)
  }
  const idx = []
  if (pkCols.length > 1) idx.push(`    (${pkCols.join(', ')}) [pk]`)
  for (const u of uniques.filter((x) => x.t === t.t)) idx.push(`    (${u.cols.join(', ')}) [unique]`)
  if (idx.length) out.push('', '  indexes {', ...idx, '  }')
  const note = [t.comment, t.rls ? 'RLS activée.' : 'ATTENTION : RLS désactivée.'].filter(Boolean).join(' ')
  out.push('', `  Note: ${q(note)}`)
  out.push('}', '')
}
for (const f of d.fks ?? []) {
  out.push(`Ref: ${f.t.replace(/^public\./, '')}.${f.col} > ${f.rt.replace(/^public\./, '')}.${f.rcol} [delete: ${onDelete[f.del] ?? 'no action'}]`)
}
out.push('')
await writeFile(new URL('../docs/schema.dbml', import.meta.url), out.join('\n'))
console.log(`✅ docs/schema.dbml écrit : ${d.tables.length} tables, ${(d.fks ?? []).length} relations, ${(d.enums ?? []).length} énumérations.`)
