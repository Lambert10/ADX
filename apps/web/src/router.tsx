import { createBrowserRouter, Navigate } from "react-router-dom";
import Login from "./pages/Login";
import Projects from "./pages/Projects";
import { getToken } from "./auth/token";
import ProjectDetail from "./pages/ProjectDetail";
import NotificationsPage from "./pages/Notifications";
import ApprovalsPage from "./pages/Approvals";
import AppShell from "./layouts/AppShell";
import ModulePlaceholder from "./pages/ModulePlaceholder";
import DocumentsTemplatesPage from "./pages/DocumentsTemplates";
import ReportsPage from "./pages/Reports";
import ClientsTenantsPage from "./pages/ClientsTenants";
import UsersRolesPage from "./pages/UsersRoles";
import DocumentDetailPage from "./pages/DocumentDetail";
import AuditPage from "./pages/Audit";
import SettingsPage from "./pages/Settings";

function Protected({ children }: { children: JSX.Element }) {
  return getToken() ? children : <Navigate to="/login" replace />;
}

export const router = createBrowserRouter([
  { path: "/login", element: <Login /> },
  {
    path: "/",
    element: (
      <Protected>
        <AppShell />
      </Protected>
    ),
    children: [
      { index: true, element: <Navigate to="/projects" replace /> },
      { path: "projects", element: <Projects /> },
      { path: "projects/:id", element: <ProjectDetail /> },
      { path: "approvals", element: <ApprovalsPage /> },
      { path: "notifications", element: <NotificationsPage /> },
      { path: "modules/documents", element: <DocumentsTemplatesPage /> },
      { path: "modules/reports", element: <ReportsPage /> },
      { path: "modules/clients", element: <ClientsTenantsPage /> },
      { path: "modules/rbac", element: <UsersRolesPage /> },
      { path: "modules/audit", element: <AuditPage /> },
      { path: "modules/settings", element: <SettingsPage /> },
      { path: "documents/:id", element: <DocumentDetailPage /> },
      { path: "modules/:moduleKey", element: <ModulePlaceholder /> },
    ],
  },

]);
