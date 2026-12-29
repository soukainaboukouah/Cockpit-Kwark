import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider'
import { HomeRedirect, ProtectedRoute } from './auth/ProtectedRoute'
import { AppLayout } from './components/AppLayout'
import { NAV_ITEMS } from './lib/roles'
import { AdminUsersPage } from './pages/AdminUsersPage'
import { AiJournalPage } from './pages/AiJournalPage'
import { PublicLayout } from './components/PublicLayout'
import { useAuth } from './auth/AuthProvider'
import { Loader } from './components/ui'
import { HelpdeskPage } from './pages/HelpdeskPage'
import { RgpdPage } from './pages/RgpdPage'
import { ComingSoonPage } from './pages/ComingSoonPage'
import { DashboardPage } from './pages/DashboardPage'
import { DesignSystemPage } from './pages/DesignSystemPage'
import { ForgotPasswordPage } from './pages/ForgotPasswordPage'
import { MyRequestsPage } from './pages/MyRequestsPage'
import { TrashPage } from './pages/TrashPage'
import { AutomationsPage } from './pages/AutomationsPage'
import { SignupPage } from './pages/SignupPage'
import { LoginPage } from './pages/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { ProjectPage } from './pages/ProjectPage'
import { SprintReportPage } from './pages/SprintReportPage'
import { ProjectsPage } from './pages/ProjectsPage'
import { TeamTimesheetPage } from './pages/TeamTimesheetPage'
import { TimesheetPage } from './pages/TimesheetPage'
import { TicketsPage } from './pages/TicketsPage'
import { SetPasswordPage } from './pages/SetPasswordPage'
import { TicketPage } from './pages/TicketPage'
import { AdminShell } from './pages/AdminShell'
import { MyWorkPage } from './pages/MyWorkPage'
import { ProfilePage } from './pages/ProfilePage'

// Pages déjà construites ; toutes les autres entrées du menu affichent « Bientôt disponible ».
const BUILT_PAGES: Record<string, ReactNode> = {
  '/mon-travail': <MyWorkPage />,
  '/projets': <ProjectsPage />,
  '/mes-demandes': <MyRequestsPage />,
  '/tickets': <TicketsPage />,
  '/feuille-de-temps': <TimesheetPage />,
  '/feuilles-equipe': <TeamTimesheetPage />,
  '/tableau-de-bord': <DashboardPage />,
}

/** /helpdesk est public : avec le menu de l'application si la personne est connectée, sans menu sinon. */
function HelpdeskRoute() {
  const { profile, loading } = useAuth()
  if (loading) return <Loader fullPage label="Chargement…" />
  if (profile) {
    return (
      <AppLayout>
        <HelpdeskPage />
      </AppLayout>
    )
  }
  return (
    <PublicLayout>
      <HelpdeskPage />
    </PublicLayout>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Écrans publics */}
          <Route path="/connexion" element={<LoginPage />} />
          <Route path="/inscription" element={<SignupPage />} />
          <Route path="/mot-de-passe-oublie" element={<ForgotPasswordPage />} />
          <Route path="/choix-mot-de-passe" element={<SetPasswordPage />} />

          {/* Pages publiques : le helpdesk fonctionne sans compte */}
          <Route path="/helpdesk" element={<HelpdeskRoute />} />
          <Route
            path="/mentions-rgpd"
            element={
              <PublicLayout>
                <RgpdPage />
              </PublicLayout>
            }
          />

          {/* Application (connexion obligatoire) */}
          <Route path="/" element={<HomeRedirect />} />
          <Route element={<ProtectedRoute />}>
            {/* Vitrine du design system : réservée aux super admins, sans menu latéral */}
            <Route element={<ProtectedRoute roles={['super_admin']} />}>
              <Route path="/design-system" element={<DesignSystemPage />} />
            </Route>
            <Route element={<AppLayout />}>
              <Route path="/mon-profil" element={<ProfilePage />} />
              {/* Pages de détail : le contenu est filtré par les règles d'accès de la base */}
              <Route element={<ProtectedRoute roles={['membre', 'super_admin']} />}>
                <Route path="/projets/:projectId" element={<ProjectPage />} />
                <Route path="/projets/:projectId/sprints/:sprintId" element={<SprintReportPage />} />
                <Route path="/projets/:projectId/tickets/:ticketNumber" element={<TicketPage />} />
              </Route>
              <Route element={<ProtectedRoute roles={['membre', 'super_admin']} />}>
                <Route path="/tickets/corbeille" element={<TrashPage />} />
                <Route path="/tickets/:ticketNumber" element={<TicketPage />} />
              </Route>
              <Route element={<ProtectedRoute roles={['collaborateur', 'super_admin']} />}>
                <Route path="/mes-demandes/:ticketNumber" element={<TicketPage />} />
              </Route>
              {/* Administration : onglets Utilisateurs / Journal de l'IA (super admins) */}
              <Route element={<ProtectedRoute roles={['super_admin']} />}>
                <Route path="/administration" element={<AdminShell />}>
                  <Route index element={<AdminUsersPage />} />
                  <Route path="journal-ia" element={<AiJournalPage />} />
                  <Route path="automatisations" element={<AutomationsPage />} />
                </Route>
                <Route path="/journal-ia" element={<Navigate to="/administration/journal-ia" replace />} />
              </Route>
              {NAV_ITEMS.filter((item) => item.path !== '/helpdesk' && item.path !== '/administration').map((item) => (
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
