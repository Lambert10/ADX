import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import {
  fetchDashboard,
  fetchNotifications,
  fetchPendingApprovals,
  type DashboardMetrics,
} from "../api/workspace";
import { useAuth } from "../auth/AuthContext";
import { useWorkspaceSettings } from "../settings/WorkspaceSettingsContext";

type ProjectStatus = "DRAFT" | "ACTIVE" | "ON_HOLD" | "COMPLETED" | "CANCELLED";

type Project = {
  id: string;
  name: string;
  code?: string | null;
  status?: ProjectStatus;
  description?: string | null;
  createdAt: string;
  updatedAt: string;
  client?: { id: string; name: string; code?: string | null } | null;
};

type ClientOption = {
  id: string;
  name: string;
  code?: string | null;
};

type PendingApproval = {
  id: string;
  type: string;
  title: string;
  status: string;
  dueAt: string | null;
  project: { id: string; name: string };
};

type NotificationItem = {
  id: string;
  title: string;
  message: string;
  status: string;
  dueAt: string | null;
};

type HttpError = {
  response?: {
    status?: number;
    data?: { error?: string };
  };
};

type ExecutionMilestone = {
  id: string;
  title: string;
  owner: string;
  dueDate: string;
  status: "PLANNED" | "IN_PROGRESS" | "DONE" | "BLOCKED";
  notes: string;
};

type ExecutionRisk = {
  id: string;
  title: string;
  owner: string;
  probability: "LOW" | "MEDIUM" | "HIGH";
  impact: "LOW" | "MEDIUM" | "HIGH";
  status: "OPEN" | "MITIGATED" | "CLOSED";
  mitigation: string;
};

type ExecutionTask = {
  id: string;
  title: string;
  owner: string;
  dueDate: string;
  done: boolean;
  notes: string;
};

type ExecutionPlan = {
  objective: string;
  scope: string;
  deliverables: string;
  successCriteria: string;
  assumptions: string;
  sponsor: string;
  projectManager: string;
  communicationCadence: string;
  communicationChannel: string;
  stakeholders: string;
  plannedBudget: number;
  consumedBudget: number;
  plannedHours: number;
  consumedHours: number;
  nextSevenDays: string;
  milestones: ExecutionMilestone[];
  risks: ExecutionRisk[];
  tasks: ExecutionTask[];
  updatedAt: string;
};

const EXECUTION_PLANS_KEY = "adx_project_execution_plans_v1";

export default function Projects() {
  const navigate = useNavigate();
  const { logout, user, hasPermission, switchTenant } = useAuth();
  const { settings } = useWorkspaceSettings();

  const canCreateProject = hasPermission("projects:create");

  const [items, setItems] = useState<Project[]>([]);
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [pendingApprovals, setPendingApprovals] = useState<PendingApproval[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [exportClientId, setExportClientId] = useState("");
  const [exportStatus, setExportStatus] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createCode, setCreateCode] = useState("");
  const [createClientId, setCreateClientId] = useState("");
  const [createStatus, setCreateStatus] = useState<ProjectStatus>("ACTIVE");
  const [createDescription, setCreateDescription] = useState("");
  const [createObjective, setCreateObjective] = useState("");
  const [createScope, setCreateScope] = useState("");
  const [createDeliverables, setCreateDeliverables] = useState("");
  const [createSuccessCriteria, setCreateSuccessCriteria] = useState("");
  const [createAssumptions, setCreateAssumptions] = useState("");
  const [createSponsor, setCreateSponsor] = useState("");
  const [createProjectManager, setCreateProjectManager] = useState("");
  const [createStakeholders, setCreateStakeholders] = useState("");
  const [createCommunicationCadence, setCreateCommunicationCadence] = useState(
    "Comite semanal + estatus operativo diario"
  );
  const [createCommunicationChannel, setCreateCommunicationChannel] = useState(
    "Teams + correo + tablero de proyecto"
  );
  const [createPlannedBudget, setCreatePlannedBudget] = useState("");
  const [createPlannedHours, setCreatePlannedHours] = useState("");
  const [createNextSevenDays, setCreateNextSevenDays] = useState("");
  const [createBusy, setCreateBusy] = useState(false);
  const [createSuccess, setCreateSuccess] = useState("");
  const [createdProjectId, setCreatedProjectId] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const showPendingApprovalsPanel = settings.dashboard.showPendingApprovalsPanel;
  const showNotificationsPanel = settings.dashboard.showNotificationsPanel;

  const exportClients = useMemo(
    () =>
      Array.from(
        new Map(
          items
            .filter((project) => project.client?.id)
            .map((project) => [project.client!.id, project.client!])
        ).values()
      ),
    [items]
  );

  async function load() {
    setLoading(true);
    setError("");

    try {
      const [projectsRes, dashboardRes, approvalsRes, notificationsRes, clientsRes] = await Promise.all([
        api.get<Project[]>("/projects"),
        fetchDashboard(),
        fetchPendingApprovals(),
        fetchNotifications(),
        api.get<ClientOption[]>("/workspace/clients"),
      ]);

      const data = projectsRes.data;
      const arr: Project[] = Array.isArray(data)
        ? data
        : Array.isArray((data as { items?: Project[] })?.items)
          ? (data as { items: Project[] }).items
          : data
            ? [data as Project]
            : [];

      setItems(arr);
      setClients(clientsRes.data ?? []);
      setMetrics(dashboardRes);
      setPendingApprovals(approvalsRes.slice(0, 6));
      setNotifications(notificationsRes.slice(0, 6));
    } catch (err: unknown) {
      const details = err as HttpError;
      const status = details.response?.status ?? null;

      if (status === 401) {
        logout();
        navigate("/login");
        return;
      }

      setError(details.response?.data?.error ?? "No se pudieron cargar proyectos");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (settings.dashboard.defaultProjectStatusFilter !== "ALL") {
      setExportStatus(settings.dashboard.defaultProjectStatusFilter);
    }
    setCreateStatus(settings.projects.defaultNewProjectStatus);
    if (settings.projects.autoOpenCreate && canCreateProject) {
      setCreateOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings]);

  function onLogout() {
    logout();
    navigate("/login");
  }

  async function onExportExcel() {
    try {
      const response = await api.get("/reports/portfolio/export.xlsx", {
        params: {
          clientId: exportClientId || undefined,
          status: exportStatus || undefined,
        },
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(response.data);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "portfolio-report.xlsx";
      anchor.click();
      window.URL.revokeObjectURL(url);
    } catch {
      setError("No se pudo exportar el reporte");
    }
  }

  async function onSwitchTenant(tenantId: string) {
    if (!tenantId || tenantId === user?.tenant.id) {
      return;
    }
    try {
      await switchTenant(tenantId);
      window.location.reload();
    } catch {
      setError("No se pudo cambiar de tenant");
    }
  }

  function resetCreateForm() {
    setCreateName("");
    setCreateCode("");
    setCreateClientId("");
    setCreateStatus("ACTIVE");
    setCreateDescription("");
    setCreateObjective("");
    setCreateScope("");
    setCreateDeliverables("");
    setCreateSuccessCriteria("");
    setCreateAssumptions("");
    setCreateSponsor("");
    setCreateProjectManager("");
    setCreateStakeholders("");
    setCreateCommunicationCadence("Comite semanal + estatus operativo diario");
    setCreateCommunicationChannel("Teams + correo + tablero de proyecto");
    setCreatePlannedBudget("");
    setCreatePlannedHours("");
    setCreateNextSevenDays("");
  }

  function persistExecutionPlan(projectId: string) {
    const current = readExecutionPlans();
    current[projectId] = {
      objective: createObjective.trim() || "Definir impacto, alcance y resultados esperados.",
      scope: createScope.trim() || "Alcance por definir durante planificacion detallada.",
      deliverables: createDeliverables.trim() || "Plan, entregables y cierre documental.",
      successCriteria: createSuccessCriteria.trim() || "Cumplir hitos, calidad y adopcion esperada.",
      assumptions: createAssumptions.trim() || "Dependencias de negocio y tecnicas validadas.",
      sponsor: createSponsor.trim(),
      projectManager: createProjectManager.trim(),
      communicationCadence: createCommunicationCadence.trim(),
      communicationChannel: createCommunicationChannel.trim(),
      stakeholders: createStakeholders.trim(),
      plannedBudget: toSafeNumber(createPlannedBudget),
      consumedBudget: 0,
      plannedHours: toSafeNumber(createPlannedHours),
      consumedHours: 0,
      nextSevenDays:
        createNextSevenDays.trim() ||
        "Kickoff, detalle de alcance, planificacion operativa y asignacion de owners.",
      milestones: [
        {
          id: createLocalId(),
          title: "Kickoff",
          owner: createProjectManager.trim(),
          dueDate: toDateInput(addDays(new Date(), 7)),
          status: "PLANNED",
          notes: "Alinear objetivos y gobierno del proyecto.",
        },
        {
          id: createLocalId(),
          title: "Plan detallado aprobado",
          owner: createSponsor.trim(),
          dueDate: toDateInput(addDays(new Date(), 21)),
          status: "PLANNED",
          notes: "Validar roadmap y presupuesto.",
        },
      ],
      risks: [
        {
          id: createLocalId(),
          title: "Riesgo inicial no evaluado",
          owner: createProjectManager.trim(),
          probability: "MEDIUM",
          impact: "MEDIUM",
          status: "OPEN",
          mitigation: "Definir matriz de riesgos en primera semana.",
        },
      ],
      tasks: [
        {
          id: createLocalId(),
          title: "Configurar plan operativo",
          owner: createProjectManager.trim(),
          dueDate: toDateInput(addDays(new Date(), 3)),
          done: false,
          notes: "",
        },
      ],
      updatedAt: new Date().toISOString(),
    } satisfies ExecutionPlan;

    writeExecutionPlans(current);
  }

  async function onCreateProject() {
    if (!createName.trim()) {
      setError("El nombre del proyecto es obligatorio");
      return;
    }
    if (settings.projects.requireCodeOnCreate && !createCode.trim()) {
      setError("El codigo es obligatorio segun configuracion del workspace");
      return;
    }

    setCreateBusy(true);
    setError("");
    setCreateSuccess("");
    setCreatedProjectId("");

    try {
      const response = await api.post<{ id: string }>("/projects", {
        name: createName.trim(),
        code: createCode.trim() || undefined,
        clientId: createClientId || undefined,
        description: createDescription.trim() || undefined,
        status: createStatus,
      });

      const newId = response.data?.id;
      if (newId) {
        persistExecutionPlan(newId);
        setCreatedProjectId(newId);
      }

      setCreateSuccess(
        "Proyecto creado correctamente. Ya esta disponible en Proyectos, Documentos y Plantillas, Reporteria, Auditoria y Notificaciones."
      );
      resetCreateForm();
      setCreateOpen(false);
      await load();
    } catch (err: unknown) {
      const details = err as HttpError;
      setError(details.response?.data?.error ?? "No se pudo crear el proyecto");
    } finally {
      setCreateBusy(false);
    }
  }

  return (
    <div style={{ padding: 24, display: "grid", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 16 }}>
        <div>
          <Link to="/projects" className="home-anchor" style={{ fontSize: 22 }} title="Volver al home">
            ADX Workspace
          </Link>
          <div style={{ color: "#6b7280" }}>
            {user?.tenant.name} ({user?.role})
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", justifyContent: "end" }}>
          <button onClick={() => navigate("/notifications")} style={{ padding: 10, fontWeight: 700 }}>
            Notificaciones
            {metrics ? ` (${metrics.unreadNotifications})` : ""}
          </button>

          {user?.memberships && user.memberships.length > 1 && (
            <select
              value={user.tenant.id}
              onChange={(event) => void onSwitchTenant(event.target.value)}
              style={{ padding: 8 }}
            >
              {user.memberships.map((membership) => (
                <option value={membership.tenant.id} key={membership.id}>
                  {membership.tenant.name} ({membership.role})
                </option>
              ))}
            </select>
          )}

          {hasPermission("reports:export") && (
            <>
              <select
                value={exportClientId}
                onChange={(event) => setExportClientId(event.target.value)}
                style={{ padding: 8 }}
              >
                <option value="">Todos los clientes</option>
                {exportClients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.name}
                  </option>
                ))}
              </select>

              <select
                value={exportStatus}
                onChange={(event) => setExportStatus(event.target.value)}
                style={{ padding: 8 }}
              >
                <option value="">Todos los estados</option>
                <option value="ACTIVE">Active</option>
                <option value="ON_HOLD">On hold</option>
                <option value="COMPLETED">Completed</option>
                <option value="CANCELLED">Cancelled</option>
                <option value="DRAFT">Draft</option>
              </select>
            </>
          )}

          {hasPermission("reports:export") && (
            <button onClick={() => void onExportExcel()} style={{ padding: 10, fontWeight: 700 }}>
              Exportar Excel
            </button>
          )}

          <button onClick={onLogout} style={{ padding: 10, fontWeight: 700 }}>
            Cerrar sesion
          </button>
        </div>
      </div>

      {canCreateProject && (
        <div style={{ display: "flex", justifyContent: "flex-start" }}>
          <button
            onClick={() => setCreateOpen((current) => !current)}
            style={{ padding: 10, fontWeight: 700 }}
          >
            {createOpen ? "Ocultar creacion" : "Crear proyecto"}
          </button>
        </div>
      )}

      {canCreateProject && createOpen && (
        <Section title="Crear proyecto completo">
          <div style={{ display: "grid", gap: 10 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8 }}>
              <input
                placeholder="Nombre del proyecto *"
                value={createName}
                onChange={(event) => setCreateName(event.target.value)}
              />
              <input
                placeholder="Codigo"
                value={createCode}
                onChange={(event) => setCreateCode(event.target.value)}
              />
              <select value={createClientId} onChange={(event) => setCreateClientId(event.target.value)}>
                <option value="">Sin cliente</option>
                {clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.name}
                  </option>
                ))}
              </select>
              <select
                value={createStatus}
                onChange={(event) => setCreateStatus(event.target.value as ProjectStatus)}
              >
                <option value="DRAFT">Draft</option>
                <option value="ACTIVE">Active</option>
                <option value="ON_HOLD">On hold</option>
                <option value="COMPLETED">Completed</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </div>

            <textarea
              placeholder="Descripcion general del proyecto"
              value={createDescription}
              onChange={(event) => setCreateDescription(event.target.value)}
              style={{ minHeight: 72 }}
            />

            <div style={{ fontWeight: 800, color: "#29476d" }}>Plan inicial de ejecucion</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 8 }}>
              <textarea
                placeholder="Objetivo de negocio"
                value={createObjective}
                onChange={(event) => setCreateObjective(event.target.value)}
                style={{ minHeight: 72 }}
              />
              <textarea
                placeholder="Alcance funcional"
                value={createScope}
                onChange={(event) => setCreateScope(event.target.value)}
                style={{ minHeight: 72 }}
              />
              <textarea
                placeholder="Entregables clave"
                value={createDeliverables}
                onChange={(event) => setCreateDeliverables(event.target.value)}
                style={{ minHeight: 72 }}
              />
              <textarea
                placeholder="Criterios de exito"
                value={createSuccessCriteria}
                onChange={(event) => setCreateSuccessCriteria(event.target.value)}
                style={{ minHeight: 72 }}
              />
            </div>

            <textarea
              placeholder="Supuestos y restricciones"
              value={createAssumptions}
              onChange={(event) => setCreateAssumptions(event.target.value)}
              style={{ minHeight: 70 }}
            />

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8 }}>
              <input
                placeholder="Sponsor"
                value={createSponsor}
                onChange={(event) => setCreateSponsor(event.target.value)}
              />
              <input
                placeholder="Project manager"
                value={createProjectManager}
                onChange={(event) => setCreateProjectManager(event.target.value)}
              />
              <input
                placeholder="Presupuesto planificado (USD)"
                type="number"
                value={createPlannedBudget}
                onChange={(event) => setCreatePlannedBudget(event.target.value)}
              />
              <input
                placeholder="Horas planificadas"
                type="number"
                value={createPlannedHours}
                onChange={(event) => setCreatePlannedHours(event.target.value)}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
              <input
                placeholder="Cadencia de comunicacion"
                value={createCommunicationCadence}
                onChange={(event) => setCreateCommunicationCadence(event.target.value)}
              />
              <input
                placeholder="Canal principal"
                value={createCommunicationChannel}
                onChange={(event) => setCreateCommunicationChannel(event.target.value)}
              />
              <input
                placeholder="Stakeholders clave"
                value={createStakeholders}
                onChange={(event) => setCreateStakeholders(event.target.value)}
              />
            </div>

            <textarea
              placeholder="Plan para los proximos 7 dias"
              value={createNextSevenDays}
              onChange={(event) => setCreateNextSevenDays(event.target.value)}
              style={{ minHeight: 72 }}
            />

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button onClick={() => void onCreateProject()} disabled={createBusy} style={{ padding: "10px 14px" }}>
                {createBusy ? "Creando..." : "Crear proyecto completo"}
              </button>
              <button
                onClick={resetCreateForm}
                disabled={createBusy}
                style={{
                  padding: "10px 14px",
                  background: "rgba(255,255,255,0.9)",
                  color: "#244267",
                  border: "1px solid rgba(80,109,152,0.36)",
                }}
              >
                Limpiar
              </button>
            </div>

            <div style={{ color: "#51627e", fontSize: 12 }}>
              Al crearlo, queda disponible automaticamente en: Dashboard, Proyectos, Documentos y Plantillas,
              Reporteria, Auditoria y Notificaciones.
            </div>
          </div>
        </Section>
      )}

      {loading && <div>Cargando...</div>}
      {error && <div style={{ color: "#b91c1c" }}>{error}</div>}
      {createSuccess && (
        <div
          style={{
            color: "#0f7a4a",
            border: "1px solid rgba(13,143,83,0.34)",
            borderRadius: 10,
            background: "rgba(13,143,83,0.12)",
            padding: 10,
            display: "flex",
            gap: 10,
            alignItems: "center",
            flexWrap: "wrap",
          }}
        >
          <span>{createSuccess}</span>
          {createdProjectId && (
            <>
              <button onClick={() => navigate(`/projects/${createdProjectId}`)} style={{ padding: "7px 10px" }}>
                Ver detalle
              </button>
              <button onClick={() => navigate("/approvals")} style={{ padding: "7px 10px" }}>
                Abrir vista Proyectos
              </button>
            </>
          )}
        </div>
      )}

      {!loading && !error && (
        <>
          {metrics && (
            <div className="kpi-grid">
              <MetricCard label="Proyectos" value={metrics.projectCount} />
              <MetricCard label="Aprobaciones pendientes" value={metrics.pendingApprovals} />
              <MetricCard label="Aprobaciones vencidas" value={metrics.overdueApprovals} />
              <MetricCard label="Documentos" value={metrics.documentCount} />
              <MetricCard label="Notificaciones no leidas" value={metrics.unreadNotifications} />
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 12 }}>
            <div style={{ display: "grid", gap: 12 }}>
              <Section title="Proyectos por cliente">
                <div style={{ display: "grid", gap: 10 }}>
                  {items.map((project) => (
                    <div
                      key={project.id}
                      onClick={() => navigate(`/projects/${project.id}`)}
                      style={{
                        cursor: "pointer",
                        border: "1px solid #e5e7eb",
                        borderRadius: 12,
                        padding: 12,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                        <div style={{ fontWeight: 800 }}>{project.name}</div>
                        {project.code && <div style={{ color: "#6b7280", fontSize: 12 }}>{project.code}</div>}
                      </div>
                      <div style={{ color: "#6b7280", fontSize: 13, marginTop: 4 }}>
                        Cliente: {project.client?.name ?? "Sin cliente"}
                      </div>
                      {project.description && (
                        <div style={{ color: "#4b5563", marginTop: 6 }}>{project.description}</div>
                      )}
                    </div>
                  ))}
                  {items.length === 0 && <div style={{ color: "#6b7280" }}>No hay proyectos.</div>}
                </div>
              </Section>
            </div>

            <div style={{ display: "grid", gap: 12 }}>
              {showPendingApprovalsPanel && (
                <Section title="Pendientes de aprobacion">
                  <div style={{ display: "grid", gap: 8 }}>
                    {pendingApprovals.map((approval) => (
                      <div key={approval.id} style={{ borderBottom: "1px solid #f3f4f6", paddingBottom: 6 }}>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>{approval.title}</div>
                        <div style={{ color: "#6b7280", fontSize: 12 }}>{approval.project.name}</div>
                        <div style={{ color: "#9ca3af", fontSize: 11 }}>
                          {approval.type}
                          {approval.dueAt ? ` | vence ${new Date(approval.dueAt).toLocaleDateString()}` : ""}
                        </div>
                      </div>
                    ))}
                    {pendingApprovals.length === 0 && <div style={{ color: "#6b7280" }}>Sin pendientes.</div>}
                  </div>
                </Section>
              )}

              {showNotificationsPanel && (
                <Section title="Notificaciones">
                  <div style={{ display: "grid", gap: 8 }}>
                    {notifications.map((notification) => (
                      <div key={notification.id} style={{ borderBottom: "1px solid #f3f4f6", paddingBottom: 6 }}>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>{notification.title}</div>
                        <div style={{ color: "#6b7280", fontSize: 12 }}>{notification.message}</div>
                        {notification.dueAt && (
                          <div style={{ color: "#9ca3af", fontSize: 11 }}>
                            {new Date(notification.dueAt).toLocaleDateString()}
                          </div>
                        )}
                      </div>
                    ))}
                    {notifications.length === 0 && <div style={{ color: "#6b7280" }}>Sin notificaciones.</div>}
                  </div>
                </Section>
              )}

              {!showPendingApprovalsPanel && !showNotificationsPanel && (
                <Section title="Panel secundario">
                  <div style={{ color: "#6b7280" }}>
                    Secciones ocultas por configuracion del workspace.
                  </div>
                </Section>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{ border: "1px solid #e5e7eb", borderRadius: 12, padding: 12 }}>
      <div style={{ fontWeight: 900, marginBottom: 10 }}>{title}</div>
      {children}
    </div>
  );
}

function MetricCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="kpi-card">
      <div className="kpi-card-label">{label}</div>
      <div className="kpi-card-value">{value}</div>
    </div>
  );
}

function createLocalId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `local-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function readExecutionPlans(): Record<string, ExecutionPlan> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(EXECUTION_PLANS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ExecutionPlan>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeExecutionPlans(value: Record<string, ExecutionPlan>) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(EXECUTION_PLANS_KEY, JSON.stringify(value));
}

function toSafeNumber(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function toDateInput(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
