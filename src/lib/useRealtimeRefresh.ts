import { useEffect, useRef } from 'react'
import { supabase } from './supabase'

/**
 * Temps réel (Supabase Realtime) : appelle `onChange` quand une ligne des tables données est créée,
 * modifiée ou supprimée. Les règles d'accès (RLS) s'appliquent : on ne reçoit que ce qu'on a le droit de lire.
 * Les rafales d'événements sont regroupées (un seul rechargement par `delay` ms).
 * Filet de sécurité : au retour sur l'onglet ou au retour du réseau, on recharge aussi.
 */
export function useRealtimeRefresh(name: string, tables: string[], onChange: () => void, delay = 400) {
  const cb = useRef(onChange)
  cb.current = onChange
  const key = tables.join(',')

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const fire = () => {
      clearTimeout(timer)
      timer = setTimeout(() => cb.current(), delay)
    }
    let channel = supabase.channel(`refresh:${name}`)
    for (const table of key.split(',')) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, fire)
    }
    channel.subscribe()
    const resync = () => document.visibilityState === 'visible' && fire()
    document.addEventListener('visibilitychange', resync)
    window.addEventListener('online', resync)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', resync)
      window.removeEventListener('online', resync)
      void supabase.removeChannel(channel)
    }
  }, [name, key, delay])
}
