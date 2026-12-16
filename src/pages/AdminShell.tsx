import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Tabs, type TabItem } from '../components/ui'

type AdminTab = 'utilisateurs' | 'journal-ia' | 'automatisations'

const TABS: (TabItem<AdminTab> & { path: string })[] = [
  { id: 'utilisateurs', label: 'Utilisateurs', path: '/administration' },
  { id: 'journal-ia', label: 'Journal de l’IA', path: '/administration/journal-ia' },
  { id: 'automatisations', label: 'Automatisations', path: '/administration/automatisations' },
]

/** Administration : onglets communs (Utilisateurs, Journal de l'IA…) au-dessus de la page choisie. */
export function AdminShell() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const current = TABS.find((t) => t.path !== '/administration' && pathname.startsWith(t.path)) ?? TABS[0]

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Tabs tabs={TABS} value={current.id} onChange={(id) => navigate(TABS.find((t) => t.id === id)!.path)} label="Sections de l’administration" idPrefix="admin-tab" />
      <div role="tabpanel" id={`admin-tab-panel-${current.id}`} aria-labelledby={`admin-tab-${current.id}`}>
        <Outlet />
      </div>
    </div>
  )
}
