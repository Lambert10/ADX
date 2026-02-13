import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useWorkspaceSettings } from "../settings/WorkspaceSettingsContext";
import {
  DEFAULT_WORKSPACE_SETTINGS,
  type WorkspaceSettings,
  type Role,
} from "../settings/workspaceSettings";

const MODULE_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  notifications: "Notificaciones",
  approvals: "Proyectos (plan ejecucion)",
  documents: "Documentos y Plantillas",
  audit: "Auditoria",
  reports: "Reporteria",
  clients: "Clientes y Tenants",
  rbac: "Usuarios y Roles",
  settings: "Configuracion",
};

const ROLE_OPTIONS: Role[] = ["ADMIN", "PM", "CONSULTOR", "FINANZAS", "CLIENTE", "SPONSOR", "CHANGE_MANAGER"];

export default function SettingsPage() {
  const { settings, loading, saving, error, canManage, refresh, updateSettings } = useWorkspaceSettings();
  const [draft, setDraft] = useState<WorkspaceSettings>(settings);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const dirty = useMemo(() => JSON.stringify(settings) !== JSON.stringify(draft), [settings, draft]);

  function patch(updater: (current: WorkspaceSettings) => WorkspaceSettings) {
    setDraft((current) => updater(current));
    setNotice("");
  }

  async function save() {
    const saved = await updateSettings(draft);
    if (saved) {
      setDraft(saved);
      setNotice("Configuracion guardada correctamente.");
    }
  }

  function resetDefault() {
    setDraft(DEFAULT_WORKSPACE_SETTINGS);
    setNotice("Se cargaron los valores por defecto. Guarda para aplicar.");
  }

  return (
    <div style={{ padding: 24, display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div>
          <div style={{ fontWeight: 900, fontSize: 26 }}>Configuracion</div>
          <div style={{ color: "#51627e", fontSize: 13 }}>
            Panel de control detallado para parametrizar todos los modulos del workspace.
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={() => void refresh()} disabled={loading || saving} style={{ padding: "8px 12px" }}>
            Refrescar
          </button>
          <button
            onClick={resetDefault}
            disabled={loading || saving || !canManage}
            style={{ padding: "8px 12px", background: "linear-gradient(110deg, #7d8ba3, #51627e)" }}
          >
            Valores por defecto
          </button>
          <button onClick={() => void save()} disabled={loading || saving || !dirty || !canManage} style={{ padding: "8px 12px" }}>
            Guardar cambios
          </button>
        </div>
      </div>

      {loading && <div>Cargando configuraciones...</div>}
      {error && <div style={{ color: "#b91c1c" }}>{error}</div>}
      {notice && <div style={{ color: "#0f7a4a" }}>{notice}</div>}
      {!canManage && (
        <div style={{ color: "#51627e", border: "1px dashed #bbcced", borderRadius: 10, padding: 10 }}>
          Tu rol puede visualizar, pero no editar configuraciones globales.
        </div>
      )}

      {!loading && (
        <>
          <section style={cardStyle}>
            <div style={titleStyle}>General</div>
            <div style={grid2}>
              <label style={fieldStyle}>
                <span>Nombre de la plataforma (sidebar)</span>
                <input
                  value={draft.ui.platformName}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      ui: { ...current.ui, platformName: event.target.value },
                    }))
                  }
                  disabled={!canManage}
                />
              </label>
            </div>
            <div style={{ marginTop: 8, display: "grid", gap: 6 }}>
              <div style={{ fontWeight: 700, fontSize: 13 }}>Visibilidad de modulos</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
                {Object.keys(draft.ui.moduleVisibility).map((key) => (
                  <label key={key} style={toggleStyle}>
                    <input
                      type="checkbox"
                      checked={draft.ui.moduleVisibility[key]}
                      onChange={(event) =>
                        patch((current) => ({
                          ...current,
                          ui: {
                            ...current.ui,
                            moduleVisibility: {
                              ...current.ui.moduleVisibility,
                              [key]: key === "settings" ? true : event.target.checked,
                            },
                          },
                        }))
                      }
                      disabled={!canManage || key === "settings"}
                    />
                    <span>{MODULE_LABELS[key] ?? key}</span>
                  </label>
                ))}
              </div>
            </div>
          </section>

          <section style={cardStyle}>
            <div style={titleStyle}>Dashboard y Proyectos</div>
            <div style={grid3}>
              <label style={fieldStyle}>
                <span>Estado por defecto (Dashboard/Reportes)</span>
                <select
                  value={draft.dashboard.defaultProjectStatusFilter}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      dashboard: {
                        ...current.dashboard,
                        defaultProjectStatusFilter: event.target.value as WorkspaceSettings["dashboard"]["defaultProjectStatusFilter"],
                      },
                    }))
                  }
                  disabled={!canManage}
                >
                  <option value="ALL">Todos</option>
                  <option value="DRAFT">Draft</option>
                  <option value="ACTIVE">Active</option>
                  <option value="ON_HOLD">On hold</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="CANCELLED">Cancelled</option>
                </select>
              </label>

              <label style={fieldStyle}>
                <span>Estado por defecto al crear proyecto</span>
                <select
                  value={draft.projects.defaultNewProjectStatus}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      projects: {
                        ...current.projects,
                        defaultNewProjectStatus: event.target.value as WorkspaceSettings["projects"]["defaultNewProjectStatus"],
                      },
                    }))
                  }
                  disabled={!canManage}
                >
                  <option value="DRAFT">Draft</option>
                  <option value="ACTIVE">Active</option>
                  <option value="ON_HOLD">On hold</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="CANCELLED">Cancelled</option>
                </select>
              </label>
            </div>
            <div style={togglesGrid}>
              <label style={toggleStyle}>
                <input
                  type="checkbox"
                  checked={draft.dashboard.showPendingApprovalsPanel}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      dashboard: { ...current.dashboard, showPendingApprovalsPanel: event.target.checked },
                    }))
                  }
                  disabled={!canManage}
                />
                <span>Mostrar panel pendientes de aprobacion en Dashboard</span>
              </label>
              <label style={toggleStyle}>
                <input
                  type="checkbox"
                  checked={draft.dashboard.showNotificationsPanel}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      dashboard: { ...current.dashboard, showNotificationsPanel: event.target.checked },
                    }))
                  }
                  disabled={!canManage}
                />
                <span>Mostrar panel de notificaciones en Dashboard</span>
              </label>
              <label style={toggleStyle}>
                <input
                  type="checkbox"
                  checked={draft.projects.requireCodeOnCreate}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      projects: { ...current.projects, requireCodeOnCreate: event.target.checked },
                    }))
                  }
                  disabled={!canManage}
                />
                <span>Exigir codigo al crear proyecto</span>
              </label>
              <label style={toggleStyle}>
                <input
                  type="checkbox"
                  checked={draft.projects.autoOpenCreate}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      projects: { ...current.projects, autoOpenCreate: event.target.checked },
                    }))
                  }
                  disabled={!canManage}
                />
                <span>Abrir formulario de creacion automaticamente</span>
              </label>
            </div>
          </section>

          <section style={cardStyle}>
            <div style={titleStyle}>Notificaciones</div>
            <div style={grid3}>
              <label style={fieldStyle}>
                <span>Refresco automatico (segundos, 0 desactiva)</span>
                <input
                  type="number"
                  value={draft.notifications.refreshIntervalSec}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      notifications: {
                        ...current.notifications,
                        refreshIntervalSec: Number(event.target.value || 0),
                      },
                    }))
                  }
                  disabled={!canManage}
                />
              </label>
            </div>
            <div style={togglesGrid}>
              <label style={toggleStyle}>
                <input
                  type="checkbox"
                  checked={draft.notifications.autoMarkAllReadOnOpen}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      notifications: { ...current.notifications, autoMarkAllReadOnOpen: event.target.checked },
                    }))
                  }
                  disabled={!canManage}
                />
                <span>Marcar todas como leidas al abrir la vista</span>
              </label>
            </div>
          </section>

          <section style={cardStyle}>
            <div style={titleStyle}>Proyectos Operativos (modulo Proyectos)</div>
            <div style={togglesGrid}>
              <label style={toggleStyle}>
                <input
                  type="checkbox"
                  checked={draft.projectsExecution.enableLocalPlanPersistence}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      projectsExecution: {
                        ...current.projectsExecution,
                        enableLocalPlanPersistence: event.target.checked,
                      },
                    }))
                  }
                  disabled={!canManage}
                />
                <span>Permitir persistencia local de planes de ejecucion</span>
              </label>
              <label style={toggleStyle}>
                <input
                  type="checkbox"
                  checked={draft.projectsExecution.showBudgetSection}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      projectsExecution: {
                        ...current.projectsExecution,
                        showBudgetSection: event.target.checked,
                      },
                    }))
                  }
                  disabled={!canManage}
                />
                <span>Mostrar seccion presupuesto y capacidad</span>
              </label>
              <label style={toggleStyle}>
                <input
                  type="checkbox"
                  checked={draft.projectsExecution.showRiskSection}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      projectsExecution: {
                        ...current.projectsExecution,
                        showRiskSection: event.target.checked,
                      },
                    }))
                  }
                  disabled={!canManage}
                />
                <span>Mostrar seccion riesgos y mitigacion</span>
              </label>
              <label style={toggleStyle}>
                <input
                  type="checkbox"
                  checked={draft.projectsExecution.showCalendarSection}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      projectsExecution: {
                        ...current.projectsExecution,
                        showCalendarSection: event.target.checked,
                      },
                    }))
                  }
                  disabled={!canManage}
                />
                <span>Mostrar calendario de hitos</span>
              </label>
            </div>
          </section>

          <section style={cardStyle}>
            <div style={titleStyle}>Documentos y Plantillas</div>
            <div style={grid3}>
              <label style={fieldStyle}>
                <span>Filtro de tipo por defecto</span>
                <select
                  value={draft.documents.defaultKindFilter}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      documents: {
                        ...current.documents,
                        defaultKindFilter: event.target.value as WorkspaceSettings["documents"]["defaultKindFilter"],
                      },
                    }))
                  }
                  disabled={!canManage}
                >
                  <option value="ALL">Todos</option>
                  <option value="SOW">SOW</option>
                  <option value="CHANGE_PLAN">CHANGE_PLAN</option>
                  <option value="MINUTES">MINUTES</option>
                  <option value="DELIVERABLE">DELIVERABLE</option>
                  <option value="OTHER">OTHER</option>
                </select>
              </label>
              <label style={fieldStyle}>
                <span>Maximo upload MB</span>
                <input
                  type="number"
                  value={draft.documents.maxUploadMb}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      documents: {
                        ...current.documents,
                        maxUploadMb: Number(event.target.value || 1),
                      },
                    }))
                  }
                  disabled={!canManage}
                />
              </label>
            </div>
            <div style={togglesGrid}>
              <label style={toggleStyle}>
                <input
                  type="checkbox"
                  checked={draft.documents.enableTemplateJsonEditor}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      documents: {
                        ...current.documents,
                        enableTemplateJsonEditor: event.target.checked,
                      },
                    }))
                  }
                  disabled={!canManage}
                />
                <span>Habilitar editor JSON en plantillas</span>
              </label>
              <label style={toggleStyle}>
                <input
                  type="checkbox"
                  checked={draft.documents.showStoragePath}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      documents: { ...current.documents, showStoragePath: event.target.checked },
                    }))
                  }
                  disabled={!canManage}
                />
                <span>Mostrar ruta interna de almacenamiento</span>
              </label>
            </div>
          </section>

          <section style={cardStyle}>
            <div style={titleStyle}>Reporteria y Auditoria</div>
            <div style={grid3}>
              <label style={fieldStyle}>
                <span>Estado por defecto en reporteria</span>
                <select
                  value={draft.reports.defaultStatusFilter}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      reports: {
                        ...current.reports,
                        defaultStatusFilter: event.target.value as WorkspaceSettings["reports"]["defaultStatusFilter"],
                      },
                    }))
                  }
                  disabled={!canManage}
                >
                  <option value="ALL">Todos</option>
                  <option value="DRAFT">Draft</option>
                  <option value="ACTIVE">Active</option>
                  <option value="ON_HOLD">On hold</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="CANCELLED">Cancelled</option>
                </select>
              </label>
              <label style={fieldStyle}>
                <span>Formato exportacion por defecto</span>
                <select
                  value={draft.reports.defaultExportFormat}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      reports: {
                        ...current.reports,
                        defaultExportFormat: event.target.value as "csv" | "xlsx",
                      },
                    }))
                  }
                  disabled={!canManage}
                >
                  <option value="xlsx">XLSX</option>
                  <option value="csv">CSV</option>
                </select>
              </label>
              <label style={fieldStyle}>
                <span>Filtro entidad por defecto (auditoria)</span>
                <input
                  value={draft.audit.defaultEntityTypeFilter}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      audit: { ...current.audit, defaultEntityTypeFilter: event.target.value },
                    }))
                  }
                  disabled={!canManage}
                />
              </label>
              <label style={fieldStyle}>
                <span>Filtro accion por defecto (auditoria)</span>
                <input
                  value={draft.audit.defaultActionFilter}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      audit: { ...current.audit, defaultActionFilter: event.target.value },
                    }))
                  }
                  disabled={!canManage}
                />
              </label>
            </div>
          </section>

          <section style={cardStyle}>
            <div style={titleStyle}>Clientes y Usuarios/Roles</div>
            <div style={togglesGrid}>
              <label style={toggleStyle}>
                <input
                  type="checkbox"
                  checked={draft.clients.allowClientEditForNonAdmin}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      clients: {
                        ...current.clients,
                        allowClientEditForNonAdmin: event.target.checked,
                      },
                    }))
                  }
                  disabled={!canManage}
                />
                <span>Permitir editar clientes a roles no admin</span>
              </label>
              <label style={toggleStyle}>
                <input
                  type="checkbox"
                  checked={draft.rbac.allowRoleManagement}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      rbac: {
                        ...current.rbac,
                        allowRoleManagement: event.target.checked,
                      },
                    }))
                  }
                  disabled={!canManage}
                />
                <span>Habilitar edicion de roles en Usuarios y Roles</span>
              </label>
            </div>

            <div style={{ marginTop: 8 }}>
              <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>Roles protegidos (no editable/desactivable)</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8 }}>
                {ROLE_OPTIONS.map((role) => {
                  const checked = draft.rbac.protectedRoles.includes(role);
                  const disabled = role === "ADMIN";
                  return (
                    <label key={role} style={toggleStyle}>
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disabled || !canManage}
                        onChange={(event) =>
                          patch((current) => {
                            const next = event.target.checked
                              ? Array.from(new Set([...current.rbac.protectedRoles, role]))
                              : current.rbac.protectedRoles.filter((item) => item !== role);
                            if (!next.includes("ADMIN")) next.push("ADMIN");
                            return { ...current, rbac: { ...current.rbac, protectedRoles: next } };
                          })
                        }
                      />
                      <span>{role}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

const cardStyle: CSSProperties = {
  border: "1px solid #d7e2f3",
  borderRadius: 14,
  padding: 12,
  background: "rgba(255,255,255,0.86)",
  display: "grid",
  gap: 8,
};

const titleStyle: CSSProperties = { fontWeight: 800 };
const fieldStyle: CSSProperties = { display: "grid", gap: 6 };
const grid2: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 };
const grid3: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 };
const togglesGrid: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 8 };
const toggleStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  border: "1px solid #edf2fb",
  borderRadius: 10,
  padding: "8px 10px",
  background: "rgba(255,255,255,0.72)",
};
