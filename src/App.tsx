import type { ReactNode } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider'
import { HomeRedirect, ProtectedRoute } from './auth/ProtectedRoute'
import { AppLayout } from './components/AppLayout'
import { NAV_ITEMS } from './lib/roles'
import { AdminUsersPage } from './pages/AdminUsersPage'
import { ComingSoonPage } from './pages/ComingSoonPage'
import { DesignSystemPage } from './pages/DesignSystemPage'
import { ForgotPasswordPage } from './pages/ForgotPasswordPage'
import { MyRequestsPage } from './pages/MyRequestsPage'
import { LoginPage } from './pages/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { ProjectPage } from './pages/ProjectPage'
import { ProjectsPage } from './pages/ProjectsPage'
import { SetPasswordPage } from './pages/SetPasswordPage'
import { TicketPage } from './pages/TicketPage'

// Pages déjà construites ; toutes les autres entrées du menu affichent « Bientôt disponible ».
const BUILT_PAGES: Record<string, ReactNode> = {
  '/administration': <AdminUsersPage />,
  '/projets': <ProjectsPage />,
  '/mes-demandes': <MyRequestsPage />,
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Écrans publics */}
          <Route path="/connexion" element={<LoginPage />} />
          <Route path="/mot-de-passe-oublie" element={<ForgotPasswordPage />} />
          <Route path="/choix-mot-de-passe" element={<SetPasswordPage />} />

          {/* Application (connexion obligatoire) */}
          <Route path="/" element={<HomeRedirect />} />
          <Route element={<ProtectedRoute />}>
            {/* Vitrine du design system : connexion requise, sans menu latéral */}
            <Route path="/design-system" element={<DesignSystemPage />} />
            <Route element={<AppLayout />}>
              {/* Pages de détail : le contenu est filtré par les règles d'accès de la base */}
              <Route element={<ProtectedRoute roles={['membre', 'super_admin']} />}>
                <Route path="/projets/:projectId" element={<ProjectPage />} />
              </Route>
              <Route element={<ProtectedRoute roles={['membre', 'super_admin']} />}>
                <Route path="/tickets/:ticketNumber" element={<TicketPage />} />
              </Route>
              <Route element={<ProtectedRoute roles={['collaborateur', 'super_admin']} />}>
                <Route path="/mes-demandes/:ticketNumber" element={<TicketPage />} />
              </Route>
              {NAV_ITEMS.map((item) => (
                <Route key={item.path} element={<ProtectedRoute roles={item.roles} />}>
                  <Route path={item.path} element={BUILT_PAGES[item.path] ?? <ComingSoonPage title={item.label} />} />
                </Route>
              ))}
            </Route>
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
