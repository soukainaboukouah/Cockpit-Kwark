import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { frenchError } from '../lib/errors'
import { supabase } from '../lib/supabase'
import type { AppNotification } from '../types'
import { NotificationBellView } from './ui'

const COLUMNS = 'id, user_id, ticket_id, comment_id, week_start, type, message, read_at, created_at, ticket:tickets(ticket_number)'

/**
 * Cloche de l'en-tête : notifications de la personne connectée, mises à jour en temps réel
 * (Supabase Realtime). Un clic ouvre le ticket et marque la notification comme lue.
 */
export function NotificationBell() {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const userId = profile?.id
  const [items, setItems] = useState<AppNotification[]>([])
  const [unread, setUnread] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!userId) return
    const [list, count] = await Promise.all([
      supabase.from('notifications').select(COLUMNS).order('created_at', { ascending: false }).limit(30),
      supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null),
    ])
    const err = list.error ?? count.error
    if (err) setError(frenchError(err, 'Impossible de charger les notifications.'))
    else {
      setError(null)
      setItems(list.data as unknown as AppNotification[])
      setUnread(count.count ?? 0)
    }
    setLoading(false)
  }, [userId])

  useEffect(() => {
    if (!userId) return
    void load()
    // Temps réel : toute création ou modification d'une de MES notifications recharge la liste.
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, () => void load())
      .subscribe()
    // Filet de sécurité : au retour sur l'onglet ou au retour de la connexion, on recharge.
    const refresh = () => document.visibilityState === 'visible' && void load()
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('online', refresh)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('online', refresh)
      void supabase.removeChannel(channel)
    }
  }, [userId, load])

  const viewItems = useMemo(
    () => items.map((n) => ({ id: n.id, message: n.message, createdAt: n.created_at, read: n.read_at !== null })),
    [items],
  )

  const select = async (id: string) => {
    const n = items.find((x) => x.id === id)
    if (!n) return
    if (!n.read_at) {
      const now = new Date().toISOString()
      setItems((prev) => prev.map((x) => (x.id === id ? { ...x, read_at: now } : x)))
      setUnread((u) => Math.max(0, u - 1))
      const { error: updateError } = await supabase.from('notifications').update({ read_at: now }).eq('id', id)
      if (updateError) void load()
    }
    // Un collaborateur ouvre ses demandes par « Mes demandes » ; une notification de feuille de temps ouvre la bonne semaine.
    if (n.ticket) navigate(`${profile?.role === 'collaborateur' ? '/mes-demandes' : '/tickets'}/${n.ticket.ticket_number}${n.comment_id ? `#commentaire-${n.comment_id}` : ''}`)
    else if (n.week_start) navigate(`/feuille-de-temps?vue=semaine&date=${n.week_start}`)
    else if (n.type === 'relance_feuille_de_temps') navigate('/feuille-de-temps')
  }

  const markAll = async () => {
    const now = new Date().toISOString()
    setItems((prev) => prev.map((x) => (x.read_at ? x : { ...x, read_at: now })))
    setUnread(0)
    const { error: updateError } = await supabase.from('notifications').update({ read_at: now }).is('read_at', null)
    if (updateError) void load()
  }

  return (
    <NotificationBellView
      items={viewItems}
      unreadCount={unread}
      loading={loading}
      error={error}
      onSelect={(id) => void select(id)}
      onMarkAllRead={() => void markAll()}
    />
  )
}
