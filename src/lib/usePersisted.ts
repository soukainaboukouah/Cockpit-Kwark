import { useCallback, useEffect, useState } from 'react'

/**
 * Un choix mémorisé dans le navigateur (par personne : la clé contient l'identifiant).
 * Seules les valeurs de `allowed` sont acceptées : une valeur inconnue ou un stockage indisponible donne `initial`.
 */
export function usePersisted<T extends string>(key: string, initial: T, allowed: readonly T[]): [T, (value: T) => void] {
  const read = useCallback((): T => {
    try {
      const v = window.localStorage.getItem(key)
      return (allowed as readonly string[]).includes(v ?? '') ? (v as T) : initial
    } catch {
      return initial
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, initial])
  const [value, setValue] = useState<T>(read)
  // La clé change quand la personne est connue : on relit sa valeur.
  useEffect(() => setValue(read()), [read])
  const set = useCallback(
    (next: T) => {
      setValue(next)
      try {
        window.localStorage.setItem(key, next)
      } catch {
        /* navigateur sans stockage : le choix n'est simplement pas mémorisé */
      }
    },
    [key],
  )
  return [value, set]
}
