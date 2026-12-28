import { useEffect, useRef, useState } from 'react'
import { Input } from '../ui'

/**
 * Recherche dont la valeur vit dans l'adresse de la page. L'adresse se met à jour avec un léger retard :
 * brancher le champ directement dessus faisait perdre des lettres en tapant vite. Le champ garde donc sa
 * propre saisie et ne l'envoie qu'après une courte pause.
 */
export function SearchField({ value, onSearch, className }: { value: string; onSearch: (query: string) => void; className?: string }) {
  const [draft, setDraft] = useState(value)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // Recherches envoyées mais pas encore revenues par l'adresse : leur retour ne doit pas écraser la saisie.
  const pending = useRef<string[]>([])
  const latest = useRef(onSearch)
  useEffect(() => {
    latest.current = onSearch
  })

  useEffect(() => {
    const i = pending.current.indexOf(value)
    if (i >= 0) {
      pending.current.splice(0, i + 1)
      return
    }
    // Changement venu d'ailleurs : « Effacer les filtres », vue enregistrée, bouton Précédent du navigateur.
    clearTimeout(timer.current)
    pending.current = []
    setDraft(value)
  }, [value])
  useEffect(() => () => clearTimeout(timer.current), [])

  const change = (next: string) => {
    setDraft(next)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      if (next !== (pending.current.at(-1) ?? value)) pending.current.push(next)
      latest.current(next)
    }, 200)
  }

  return <Input label="Rechercher un ticket" hideLabel type="search" placeholder="Rechercher un ticket" value={draft} onChange={(e) => change(e.target.value)} className={className} />
}
