import { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { appModules } from "../config/modules";
import { useAuth } from "../auth/AuthContext";
import { WorkspaceSettingsProvider, useWorkspaceSettings } from "../settings/WorkspaceSettingsContext";
import { fetchModuleInteractions, type ModuleInteractions } from "../api/workspace";

export default function AppShell() {
  return (
    <WorkspaceSettingsProvider>
      <AppShellContent />
    </WorkspaceSettingsProvider>
  );
}

function AppShellContent() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { settings } = useWorkspaceSettings();
  const [moduleInteractions, setModuleInteractions] = useState<ModuleInteractions>({
    dashboard: 0,
    notifications: 0,
    approvals: 0,
    documents: 0,
    audit: 0,
    reports: 0,
    clients: 0,
    rbac: 0,
    settings: 0,
  });

  function onLogout() {
    logout();
    navigate("/login");
  }

  const visibleModules = appModules.filter((item) => settings.ui.moduleVisibility[item.key] ?? true);

  useEffect(() => {
    async function loadModuleInteractions() {
      try {
        const response = await fetchModuleInteractions();
        setModuleInteractions(response);
      } catch {
        setModuleInteractions({
          dashboard: 0,
          notifications: 0,
          approvals: 0,
          documents: 0,
          audit: 0,
          reports: 0,
          clients: 0,
          rbac: 0,
          settings: 0,
        });
      }
    }

    void loadModuleInteractions();
  }, [user?.tenant.id]);

  function getBadgeValue(moduleKey: string): string {
    const value = moduleInteractions[moduleKey as keyof ModuleInteractions] ?? 0;
    if (value > 999) return "999+";
    return String(value);
  }

  return (
    <div className="app-shell">
      <aside className="app-sidebar">
        <div className="app-sidebar-top">
          <NavLink to="/projects" className="app-brand">
            {settings.ui.platformName}
          </NavLink>
          <div className="app-brand-sub">Adoption Experience</div>
        </div>

        <nav className="app-nav">
          {visibleModules.map((item) => (
            <NavLink
              key={item.key}
              to={item.path}
              className={({ isActive }) => `app-nav-item ${isActive ? "active" : ""}`}
              title={item.description}
            >
              <span>{item.label}</span>
              <span className={`app-nav-badge ${item.status}`}>{getBadgeValue(item.key)}</span>
            </NavLink>
          ))}
        </nav>

        <div className="app-sidebar-bottom">
          <div className="app-user-name">{user?.name ?? "Usuario"}</div>
          <div className="app-user-meta">
            {user?.tenant.name ?? "Tenant"} | {user?.role ?? "Rol"}
          </div>
          <button onClick={onLogout} className="app-logout-btn">
            Cerrar sesion
          </button>
        </div>
      </aside>

      <main className="app-main">
        <Outlet />
      </main>
    </div>
  );
}
