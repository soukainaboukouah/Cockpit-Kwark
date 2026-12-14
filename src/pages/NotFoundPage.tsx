import { Link } from 'react-router-dom'
import { AuthCard } from '../components/ui'

export function NotFoundPage() {
  return (
    <AuthCard title="Page introuvable" subtitle="Cette adresse ne correspond à aucune page de Cockpit Kwark.">
      <Link to="/" className="font-medium text-indigo-600 hover:text-indigo-500">
        ← Retour à l’accueil
      </Link>
    </AuthCard>
  )
}
