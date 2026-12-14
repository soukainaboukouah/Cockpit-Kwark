import { useEffect, useRef } from 'react'
import { supabase } from './supabase'
import { TICKET_COLUMNS } from './tickets'
import type { Ticket } from '../types'

/**
 * Temps réel sur les tickets (Supabase Realtime) : à chaque création ou modification, on relit
 * le ticket (la base applique les règles d'accès) puis on le fusionne dans la liste de l'écran.
 * `filter` restreint l'écoute (ex. « project_id=eq.… »). Sans filtre : tous les tickets visibles.
 */
export function useTicketsRealtime(
  name: string,
  filter: string | undefined,
  onUpsert: (ticket: Ticket) => void,
  onDelete: (id: string) => void,
  onResync: () => void,
) {
  // Toujours la dernière version des fonctions, sans se réabonner à chaque affichage.
  const cb = useRef({ onUpsert, onDelete, onResync })
  cb.current = { onUpsert, onDelete, onResync }

  useEffect(() => {
    const channel = supabase
      .channel(`tickets:${name}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tickets', ...(filter ? { filter } : {}) }, async (payload) => {
        if (payload.eventType === 'DELETE') {
          const id = (payload.old as { id?: string }).id
          if (id) cb.current.onDelete(id)
          return
        }
        const id = (payload.new as { id?: string }).id
        if (!id) return
        const { data } = await supabase.from('tickets').select(TICKET_COLUMNS).eq('id', id).maybeSingle()
        if (data) cb.current.onUpsert(data as unknown as Ticket)
      })
      .subscribe()
    // Filet de sécurité : au retour sur l'onglet ou au retour de la connexion, on recharge tout.
    const resync = () => document.visibilityState === 'visible' && cb.current.onResync()
    document.addEventListener('visibilitychange', resync)
    window.addEventListener('online', resync)
    return () => {
      document.removeEventListener('visibilitychange', resync)
      window.removeEventListener('online', resync)
      void supabase.removeChannel(channel)
    }
  }, [name, filter])
}
