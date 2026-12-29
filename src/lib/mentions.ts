/** Mentions « @Prénom Nom » dans les notes internes : fonctions pures, sans appel réseau. */
export interface Mentionable {
  id: string
  name: string
  role: string
}

const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const isWord = (c: string | undefined) => !!c && /[\p{L}\p{N}_]/u.test(c)

/** Découpe un texte en morceaux ; ceux qui valent « @nom » pour un des noms donnés sont marqués (le nom le plus long gagne). */
export function splitMentions(body: string, names: string[]): { text: string; name: string | null }[] {
  const sorted = [...new Set(names.filter(Boolean))].sort((a, b) => b.length - a.length)
  const parts: { text: string; name: string | null }[] = []
  let plain = ''
  for (let i = 0; i < body.length; ) {
    const name = body[i] === '@' && !isWord(body[i - 1]) ? sorted.find((n) => body.startsWith(n, i + 1) && !isWord(body[i + 1 + n.length])) : undefined
    if (name) {
      if (plain) parts.push({ text: plain, name: null })
      plain = ''
      parts.push({ text: `@${name}`, name })
      i += name.length + 1
    } else plain += body[i++]
  }
  if (plain) parts.push({ text: plain, name: null })
  return parts
}

/** Personnes réellement mentionnées dans le texte. */
export function mentionedIds(body: string, people: Mentionable[]): string[] {
  const found = new Set(splitMentions(body, people.map((p) => p.name)).flatMap((x) => (x.name ? [x.name] : [])))
  return people.filter((p) => found.has(p.name)).map((p) => p.id)
}

/** Ce qui est en train d'être tapé après un « @ », juste avant le curseur (`null` s'il n'y a pas de mention en cours). */
export function mentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret)
  const start = before.lastIndexOf('@')
  if (start === -1 || isWord(before[start - 1])) return null
  const query = before.slice(start + 1)
  if (query.length > 40 || /[\n@]/.test(query) || /^\s/.test(query)) return null
  return { start, query }
}

/** Personnes dont un mot du nom commence par ce qui est tapé (accents et majuscules ignorés). */
export function matchPeople(people: Mentionable[], query: string, limit = 6): Mentionable[] {
  const q = normalize(query)
  return people.filter((p) => normalize(p.name).startsWith(q) || normalize(p.name).split(/[\s-]+/).some((w) => w.startsWith(q))).slice(0, limit)
}
