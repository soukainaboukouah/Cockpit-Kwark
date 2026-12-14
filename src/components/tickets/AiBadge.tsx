import { Loader2, Sparkles, TriangleAlert } from 'lucide-react'
import { Badge } from '../ui'
import type { AiStatus } from '../../types'

/** Pastille IA d'un ticket : suggestion à traiter, analyse en cours ou échec. Rien si l'IA n'a rien à signaler. */
export function AiBadge({ status }: { status: AiStatus | null }) {
  if (status === 'propose') {
    return (
      <Badge tone="primary">
        <Sparkles className="h-3 w-3" aria-hidden="true" />
        Suggestion IA
      </Badge>
    )
  }
  if (status === 'en_attente') {
    return (
      <Badge tone="neutral">
        <Loader2 className="h-3 w-3 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        Analyse en cours…
      </Badge>
    )
  }
  if (status === 'echec') {
    return (
      <Badge tone="warning">
        <TriangleAlert className="h-3 w-3" aria-hidden="true" />
        Analyse échouée
      </Badge>
    )
  }
  return null
}
