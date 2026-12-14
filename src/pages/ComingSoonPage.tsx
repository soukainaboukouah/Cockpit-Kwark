import { Hourglass } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/ui'

export function ComingSoonPage({ title }: { title: string }) {
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title={title} />
      <EmptyState
        className="mt-8"
        icon={Hourglass}
        title="Bientôt disponible"
        description="Cette page est en cours de construction."
      />
    </div>
  )
}
