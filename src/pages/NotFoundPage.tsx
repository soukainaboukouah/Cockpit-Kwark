import { Link } from 'react-router-dom'
import { AuthCard } from '../components/ui'

export function NotFoundPage() {
  return (
    <AuthCard title="Page introuvable" subtitle="Cette adresse ne correspond à aucune page de Cockpit Kwark.">
      <Link to="/" className="text-sm font-semibold text-periwinkle-pressed hover:underline">
        ← Retour à l’accueil
      </Link>
    </AuthCard>
  )
}
