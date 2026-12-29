import { useCallback, useEffect, useId, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useRealtimeRefresh } from '../../lib/useRealtimeRefresh'

/** Nombre de semaines à valider, dans le menu (super admins). Rien quand tout est traité. */
export function PendingWeeksBadge() {
  const [count, setCount] = useState(0)
  const id = useId() // le menu existe en deux exemplaires (fixe et mobile) : un canal temps réel chacun
  const load = useCallback(async () => {
    const { count: n } = await supabase.from('timesheet_weeks').select('user_id', { count: 'exact', head: true }).eq('status', 'soumise')
    setCount(n ?? 0)
  }, [])
  useEffect(() => void load(), [load])
  useRealtimeRefresh(`a-valider${id}`, ['timesheet_weeks'], () => void load())
  if (count === 0) return null
  return (
    <span className="inline-flex min-w-5 items-center justify-center rounded-badge bg-mint px-1.5 text-xs font-bold text-navy">
      {count}
      <span className="sr-only"> à valider</span>
    </span>
  )
}
