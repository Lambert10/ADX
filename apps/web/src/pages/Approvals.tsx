import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { useWorkspaceSettings } from "../settings/WorkspaceSettingsContext";

type ProjectStatus = "DRAFT" | "ACTIVE" | "ON_HOLD" | "COMPLETED" | "CANCELLED";
type ProjectRole = "ADMIN" | "PM" | "CONSULTOR" | "FINANZAS" | "CLIENTE" | "SPONSOR" | "CHANGE_MANAGER";
type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED";
type ApprovalType = "HOURS" | "EXPENSE" | "SCOPE_CHANGE" | "INVOICE";
type DocumentKind = "SOW" | "CHANGE_PLAN" | "MINUTES" | "DELIVERABLE" | "OTHER";
type MilestoneStatus = "PLANNED" | "IN_PROGRESS" | "DONE" | "BLOCKED";
type RiskLevel = "LOW" | "MEDIUM" | "HIGH";
type RiskStatus = "OPEN" | "MITIGATED" | "CLOSED";

type ProjectListItem = {
  id: string;
  name: string;
  code?: string | null;
  status?: ProjectStatus;
  description?: string | null;
  createdAt: string;
  updatedAt: string;
  client?: { id: string; name: string; code?: string | null } | null;
};

type ProjectDetailItem = ProjectListItem & {
  members: Array<{
    id: string;
    membership: {
      id: string;
      role: ProjectRole;
      user: { id: string; name: string; email: string };
    };
  }>;
};

type ApprovalItem = {
  id: string;
  type: ApprovalType;
  status: ApprovalStatus;
  title: string;
  dueAt?: string | null;
  createdAt: string;
};

type DocumentItem = {
  id: string;
  name: string;
  kind: DocumentKind;
  version: number;
  createdAt: string;
};

type ProjectMilestone = {
  id: string;
  title: string;
  owner: string;
  dueDate: string;
  status: MilestoneStatus;
  notes: string;
};

type ProjectRisk = {
  id: string;
  title: string;
  owner: string;
  probability: RiskLevel;
  impact: RiskLevel;
  status: RiskStatus;
  mitigation: string;
};

type ProjectTask = {
  id: string;
  title: string;
  owner: string;
  dueDate: string;
  done: boolean;
  notes: string;
};

type ProjectExecutionPlan = {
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
  milestones: ProjectMilestone[];
  risks: ProjectRisk[];
  tasks: ProjectTask[];
  updatedAt: string;
};

type HttpError = {
  response?: {
    status?: number;
    data?: { error?: string };
  };
};

const EXECUTION_PLANS_KEY = "adx_project_execution_plans_v1";

export default function ApprovalsPage() {
  const navigate = useNavigate();
  const { logout, hasPermission } = useAuth();
  const { settings } = useWorkspaceSettings();

  const canViewProjects = hasPermission("projects:view");
  const canEditPlan = hasPermission("projects:update") || hasPermission("projects:create");
  const canViewApprovals = hasPermission("approvals:request") || hasPermission("approvals:review");
  const canViewDocuments = hasPermission("documents:view");
  const canPersistPlan = settings.projectsExecution.enableLocalPlanPersistence;
  const showBudgetSection = settings.projectsExecution.showBudgetSection;
  const showRiskSection = settings.projectsExecution.showRiskSection;
  const showCalendarSection = settings.projectsExecution.showCalendarSection;

  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [selectedProject, setSelectedProject] = useState<ProjectDetailItem | null>(null);
  const [projectApprovals, setProjectApprovals] = useState<ApprovalItem[]>([]);
  const [projectDocuments, setProjectDocuments] = useState<DocumentItem[]>([]);

  const [plans, setPlans] = useState<Record<string, ProjectExecutionPlan>>(() => readExecutionPlansFromStorage());
  const [dirtyPlans, setDirtyPlans] = useState<Record<string, boolean>>({});

  const [statusFilter, setStatusFilter] = useState<ProjectStatus | "">("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingContext, setLoadingContext] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [newMilestone, setNewMilestone] = useState({ title: "", owner: "", dueDate: "", status: "PLANNED" as MilestoneStatus, notes: "" });
  const [newRisk, setNewRisk] = useState({ title: "", owner: "", probability: "MEDIUM" as RiskLevel, impact: "MEDIUM" as RiskLevel, status: "OPEN" as RiskStatus, mitigation: "" });
  const [newTask, setNewTask] = useState({ title: "", owner: "", dueDate: "", notes: "" });

  const filteredProjects = useMemo(() => {
    const term = search.trim().toLowerCase();
    return projects.filter((project) => {
      if (statusFilter && project.status !== statusFilter) return false;
      if (!term) return true;
      const values = [project.name, project.code ?? "", project.client?.name ?? "", project.description ?? ""].join(" ").toLowerCase();
      return values.includes(term);
    });
  }, [projects, search, statusFilter]);

  const selectedPlan = useMemo(() => {
    if (!selectedProjectId) return null;
    return plans[selectedProjectId] ?? null;
  }, [plans, selectedProjectId]);

  const moduleMetrics = useMemo(() => ({
    filtered: filteredProjects.length,
    active: filteredProjects.filter((project) => project.status === "ACTIVE").length,
    onHold: filteredProjects.filter((project) => project.status === "ON_HOLD").length,
    completed: filteredProjects.filter((project) => project.status === "COMPLETED").length,
  }), [filteredProjects]);

  const executionProgress = useMemo(() => {
    if (!selectedPlan || selectedPlan.tasks.length === 0) return 0;
    const done = selectedPlan.tasks.filter((task) => task.done).length;
    return Math.round((done / selectedPlan.tasks.length) * 100);
  }, [selectedPlan]);

  const openHighRisks = useMemo(() => {
    if (!selectedPlan) return 0;
    return selectedPlan.risks.filter((risk) => risk.status !== "CLOSED" && (risk.probability === "HIGH" || risk.impact === "HIGH")).length;
  }, [selectedPlan]);

  const pendingApprovals = useMemo(() => projectApprovals.filter((approval) => approval.status === "PENDING").length, [projectApprovals]);

  const upcomingMilestones = useMemo(() => {
    if (!selectedPlan) return [];
    return selectedPlan.milestones.filter((milestone) => milestone.dueDate).sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 6);
  }, [selectedPlan]);

  const milestoneCalendar = useMemo(() => buildMilestoneCalendar(selectedPlan?.milestones ?? []), [selectedPlan]);

  const teamSummary = useMemo(() => {
    if (!selectedProject) return [];
    return selectedProject.members.map((member) => ({ id: member.id, role: member.membership.role, name: member.membership.user.name }));
  }, [selectedProject]);

  async function loadProjects() {
    if (!canViewProjects) {
      setLoading(false);
      setProjects([]);
      setSelectedProjectId("");
      return;
    }

    setLoading(true);
    setError("");
    setNotice("");

    try {
      const response = await api.get<ProjectListItem[]>("/projects");
      const nextProjects = response.data ?? [];
      setProjects(nextProjects);
      setSelectedProjectId((current) => {
        if (current && nextProjects.some((project) => project.id === current)) return current;
        return nextProjects[0]?.id ?? "";
      });
    } catch (err: unknown) {
      const details = err as HttpError;
      if (details.response?.status === 401) {
        logout();
        navigate("/login");
        return;
      }
      if (details.response?.status === 403) {
        setError("Tu rol no tiene permiso para consultar proyectos.");
        setProjects([]);
        return;
      }
      setError(details.response?.data?.error ?? "No se pudo cargar el modulo de proyectos.");
    } finally {
      setLoading(false);
    }
  }

  async function loadProjectContext(projectId: string) {
    if (!projectId || !canViewProjects) {
      setSelectedProject(null);
      setProjectApprovals([]);
      setProjectDocuments([]);
      return;
    }

    setLoadingContext(true);
    setError("");

    try {
      const detailRequest = api.get<ProjectDetailItem>(`/projects/${projectId}`);
      const approvalsRequest: Promise<{ data: ApprovalItem[] }> = canViewApprovals
        ? api.get<ApprovalItem[]>("/approvals", { params: { projectId } })
        : Promise.resolve({ data: [] });
      const documentsRequest: Promise<{ data: DocumentItem[] }> = canViewDocuments
        ? api.get<DocumentItem[]>(`/documents/project/${projectId}`)
        : Promise.resolve({ data: [] });

      const [detailResponse, approvalsResponse, documentsResponse] = await Promise.all([detailRequest, approvalsRequest, documentsRequest]);

      setSelectedProject(detailResponse.data);
      setProjectApprovals(approvalsResponse.data ?? []);
      setProjectDocuments(documentsResponse.data ?? []);

      setPlans((current) => {
        if (current[projectId]) return current;
        return { ...current, [projectId]: buildDefaultExecutionPlan(detailResponse.data) };
      });
    } catch (err: unknown) {
      const details = err as HttpError;
      if (details.response?.status === 401) {
        logout();
        navigate("/login");
        return;
      }
      if (details.response?.status === 404) {
        setError("Proyecto no encontrado o sin acceso.");
      } else {
        setError(details.response?.data?.error ?? "No se pudo cargar el contexto del proyecto.");
      }
      setSelectedProject(null);
      setProjectApprovals([]);
      setProjectDocuments([]);
    } finally {
      setLoadingContext(false);
    }
  }

  function updateCurrentPlan(updater: (current: ProjectExecutionPlan) => ProjectExecutionPlan) {
    if (!selectedProjectId) return;
    setPlans((current) => {
      const basePlan = current[selectedProjectId] ?? buildDefaultExecutionPlan(selectedProject);
      const nextPlan = { ...updater(basePlan), updatedAt: new Date().toISOString() };
      return { ...current, [selectedProjectId]: nextPlan };
    });
    setDirtyPlans((current) => ({ ...current, [selectedProjectId]: true }));
    setNotice("");
  }

  function saveCurrentPlan() {
    if (!selectedProjectId) return;
    if (!canPersistPlan) {
      setNotice("La persistencia local de planes esta deshabilitada por configuracion.");
      return;
    }
    setBusy(true);
    try {
      writeExecutionPlansToStorage(plans);
      setDirtyPlans((current) => ({ ...current, [selectedProjectId]: false }));
      setNotice("Plan guardado localmente en este workspace.");
    } catch {
      setError("No se pudo guardar el plan local.");
    } finally {
      setBusy(false);
    }
  }

  function resetCurrentPlan() {
    if (!selectedProjectId) return;
    setPlans((current) => ({ ...current, [selectedProjectId]: buildDefaultExecutionPlan(selectedProject) }));
    setDirtyPlans((current) => ({ ...current, [selectedProjectId]: true }));
    setNotice("Se cargo la plantilla base de ejecucion. Guarda para persistir.");
  }

  function exportCurrentPlan() {
    if (!selectedProject || !selectedPlan) return;
    const text = buildExecutionSummary(selectedProject, selectedPlan, projectApprovals, projectDocuments);
    const blob = new Blob([text], { type: "text/markdown;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${slugify(selectedProject.name)}-plan-ejecucion.md`;
    anchor.click();
    window.URL.revokeObjectURL(url);
  }

  function addMilestone() {
    if (!newMilestone.title.trim()) return;
    updateCurrentPlan((current) => ({
      ...current,
      milestones: [
        ...current.milestones,
        {
          id: createLocalId(),
          title: newMilestone.title.trim(),
          owner: newMilestone.owner.trim(),
          dueDate: newMilestone.dueDate,
          status: newMilestone.status,
          notes: newMilestone.notes.trim(),
        },
      ],
    }));
    setNewMilestone({ title: "", owner: "", dueDate: "", status: "PLANNED", notes: "" });
  }

  function addRisk() {
    if (!newRisk.title.trim()) return;
    updateCurrentPlan((current) => ({
      ...current,
      risks: [
        ...current.risks,
        {
          id: createLocalId(),
          title: newRisk.title.trim(),
          owner: newRisk.owner.trim(),
          probability: newRisk.probability,
          impact: newRisk.impact,
          status: newRisk.status,
          mitigation: newRisk.mitigation.trim(),
        },
      ],
    }));
    setNewRisk({ title: "", owner: "", probability: "MEDIUM", impact: "MEDIUM", status: "OPEN", mitigation: "" });
  }

  function addTask() {
    if (!newTask.title.trim()) return;
    updateCurrentPlan((current) => ({
      ...current,
      tasks: [...current.tasks, { id: createLocalId(), title: newTask.title.trim(), owner: newTask.owner.trim(), dueDate: newTask.dueDate, notes: newTask.notes.trim(), done: false }],
    }));
    setNewTask({ title: "", owner: "", dueDate: "", notes: "" });
  }

  useEffect(() => {
    void loadProjects();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canViewProjects]);

  useEffect(() => {
    if (!selectedProjectId) {
      setSelectedProject(null);
      setProjectApprovals([]);
      setProjectDocuments([]);
      return;
    }
    void loadProjectContext(selectedProjectId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProjectId, canViewApprovals, canViewDocuments]);

  return (
    <div className="project-hub-page">
      <header className="project-hub-header">
        <div>
          <div className="project-hub-title">Proyectos</div>
          <div className="project-hub-subtitle">Gestion integral para planificar, ejecutar y controlar cada proyecto de punta a punta.</div>
        </div>
        <div className="project-hub-header-meta">
          Filtrados: {moduleMetrics.filtered} | Activos: {moduleMetrics.active} | En pausa: {moduleMetrics.onHold} | Completados: {moduleMetrics.completed}
        </div>
      </header>

      {!canViewProjects && <div className="project-hub-alert">Tu rol no tiene permiso `projects:view` para acceder a esta vista.</div>}

      {canViewProjects && (
        <>
          <div className="project-hub-kpi-grid">
            <article className="project-hub-kpi-card"><div className="project-hub-kpi-label">Proyectos filtrados</div><div className="project-hub-kpi-value">{moduleMetrics.filtered}</div></article>
            <article className="project-hub-kpi-card"><div className="project-hub-kpi-label">Proyectos activos</div><div className="project-hub-kpi-value">{moduleMetrics.active}</div></article>
            <article className="project-hub-kpi-card"><div className="project-hub-kpi-label">En pausa</div><div className="project-hub-kpi-value">{moduleMetrics.onHold}</div></article>
            <article className="project-hub-kpi-card"><div className="project-hub-kpi-label">Completados</div><div className="project-hub-kpi-value">{moduleMetrics.completed}</div></article>
          </div>

          <section className="project-hub-filters">
            <div className="project-hub-section-title">Filtro de cartera</div>
            <div className="project-hub-grid three">
              <label className="project-hub-field"><span>Buscar proyecto / cliente / codigo</span><input placeholder="Ej: CAPEX 2026, Abastible, METROGAS..." value={search} onChange={(event) => setSearch(event.target.value)} /></label>
              <label className="project-hub-field">
                <span>Estado del proyecto</span>
                <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as ProjectStatus | "")}>
                  <option value="">Todos los estados</option>
                  <option value="DRAFT">Borrador</option><option value="ACTIVE">Activo</option><option value="ON_HOLD">En pausa</option><option value="COMPLETED">Completado</option><option value="CANCELLED">Cancelado</option>
                </select>
              </label>
              <div className="project-hub-actions"><button onClick={() => void loadProjects()} disabled={busy || loading}>Refrescar</button></div>
            </div>
          </section>

          {loading && <div className="project-hub-loading">Cargando proyectos...</div>}
          {error && <div className="project-hub-alert error">{error}</div>}
          {notice && <div className="project-hub-alert success">{notice}</div>}

          {!loading && !error && (
            <div className="project-hub-shell">
              <aside className="project-hub-list">
                <div className="project-hub-section-title">Portafolio de proyectos</div>
                <div className="project-hub-list-items">
                  {filteredProjects.map((project) => (
                    <button key={project.id} type="button" className={`project-hub-project-card ${selectedProjectId === project.id ? "active" : ""}`} onClick={() => setSelectedProjectId(project.id)}>
                      <div className="project-hub-project-title-row"><span className="project-hub-project-title">{project.name}</span><span className={`project-hub-pill ${project.status?.toLowerCase() ?? "active"}`}>{translateProjectStatus(project.status)}</span></div>
                      <div className="project-hub-project-meta">Cliente: {project.client?.name ?? "Sin cliente"} {project.code ? `| ${project.code}` : ""}</div>
                      {project.description && <div className="project-hub-project-description">{project.description}</div>}
                    </button>
                  ))}
                  {filteredProjects.length === 0 && <div className="project-hub-empty">No hay proyectos para los filtros actuales.</div>}
                </div>
              </aside>

              <section className="project-hub-workspace">
                {!selectedProjectId && <div className="project-hub-empty">Selecciona un proyecto para construir su plan de ejecucion.</div>}
                {selectedProjectId && loadingContext && <div className="project-hub-loading">Cargando contexto del proyecto...</div>}
                {selectedProjectId && !loadingContext && selectedProject && selectedPlan && (
                  <div className="project-hub-workspace-content">
                    <header className="project-hub-workspace-header">
                      <div>
                        <div className="project-hub-project-main-title">{selectedProject.name}</div>
                        <div className="project-hub-project-meta-line">
                          <span className={`project-hub-pill ${selectedProject.status?.toLowerCase() ?? "active"}`}>{translateProjectStatus(selectedProject.status)}</span>
                          <span>Cliente: {selectedProject.client?.name ?? "Sin cliente"}</span>
                          <span>Codigo: {selectedProject.code ?? "Sin codigo"}</span>
                          <span>Actualizado: {formatDateTime(selectedProject.updatedAt)}</span>
                        </div>
                      </div>
                      <div className="project-hub-toolbar">
                        <button className="project-hub-btn-secondary" onClick={saveCurrentPlan} disabled={!canEditPlan || busy || !canPersistPlan}>Guardar plan</button>
                        <button className="project-hub-btn-secondary" onClick={exportCurrentPlan}>Exportar resumen</button>
                        <button className="project-hub-btn-muted" disabled>Compartir <span className="project-hub-soon">PRONTO</span></button>
                        <button className="project-hub-btn-secondary" onClick={resetCurrentPlan} disabled={!canEditPlan}>Recargar plantilla</button>
                        <button className="project-hub-btn-secondary" onClick={() => navigate(`/projects/${selectedProject.id}`)}>Ver detalle</button>
                      </div>
                    </header>

                    {dirtyPlans[selectedProject.id] && <div className="project-hub-note">Hay cambios pendientes de guardado en el plan de ejecucion.</div>}
                    {!canEditPlan && <div className="project-hub-note">Tu rol puede ver el plan, pero no editarlo (`projects:update` requerido).</div>}

                    <div className="project-hub-kpi-grid compact">
                      <article className="project-hub-kpi-card"><div className="project-hub-kpi-label">Avance checklist</div><div className="project-hub-kpi-value">{executionProgress}%</div></article>
                      <article className="project-hub-kpi-card"><div className="project-hub-kpi-label">Riesgos altos abiertos</div><div className="project-hub-kpi-value">{openHighRisks}</div></article>
                      <article className="project-hub-kpi-card"><div className="project-hub-kpi-label">Aprobaciones pendientes</div><div className="project-hub-kpi-value">{pendingApprovals}</div></article>
                      <article className="project-hub-kpi-card"><div className="project-hub-kpi-label">Documentos del proyecto</div><div className="project-hub-kpi-value">{projectDocuments.length}</div></article>
                    </div>

                    {showBudgetSection && (
                    <section className="project-hub-section">
                      <div className="project-hub-section-title">Resumen integral del proyecto</div>
                      <div className="project-hub-grid two">
                        <label className="project-hub-field"><span>Objetivo de negocio</span><textarea className="project-hub-textarea" value={selectedPlan.objective} onChange={(event) => updateCurrentPlan((current) => ({ ...current, objective: event.target.value }))} disabled={!canEditPlan} /></label>
                        <label className="project-hub-field"><span>Alcance funcional</span><textarea className="project-hub-textarea" value={selectedPlan.scope} onChange={(event) => updateCurrentPlan((current) => ({ ...current, scope: event.target.value }))} disabled={!canEditPlan} /></label>
                        <label className="project-hub-field"><span>Entregables clave</span><textarea className="project-hub-textarea" value={selectedPlan.deliverables} onChange={(event) => updateCurrentPlan((current) => ({ ...current, deliverables: event.target.value }))} disabled={!canEditPlan} /></label>
                        <label className="project-hub-field"><span>Criterios de exito</span><textarea className="project-hub-textarea" value={selectedPlan.successCriteria} onChange={(event) => updateCurrentPlan((current) => ({ ...current, successCriteria: event.target.value }))} disabled={!canEditPlan} /></label>
                        <label className="project-hub-field full"><span>Supuestos y restricciones</span><textarea className="project-hub-textarea" value={selectedPlan.assumptions} onChange={(event) => updateCurrentPlan((current) => ({ ...current, assumptions: event.target.value }))} disabled={!canEditPlan} /></label>
                      </div>
                    </section>
                    )}

                    {showCalendarSection && (
                    <section className="project-hub-section">
                      <div className="project-hub-section-title">Gobernanza y comunicaciones</div>
                      <div className="project-hub-grid two">
                        <label className="project-hub-field"><span>Sponsor ejecutivo</span><input value={selectedPlan.sponsor} onChange={(event) => updateCurrentPlan((current) => ({ ...current, sponsor: event.target.value }))} disabled={!canEditPlan} /></label>
                        <label className="project-hub-field"><span>Project manager</span><input value={selectedPlan.projectManager} onChange={(event) => updateCurrentPlan((current) => ({ ...current, projectManager: event.target.value }))} disabled={!canEditPlan} /></label>
                        <label className="project-hub-field"><span>Cadencia de seguimiento</span><input value={selectedPlan.communicationCadence} onChange={(event) => updateCurrentPlan((current) => ({ ...current, communicationCadence: event.target.value }))} disabled={!canEditPlan} /></label>
                        <label className="project-hub-field"><span>Canal principal</span><input value={selectedPlan.communicationChannel} onChange={(event) => updateCurrentPlan((current) => ({ ...current, communicationChannel: event.target.value }))} disabled={!canEditPlan} /></label>
                        <label className="project-hub-field full"><span>Stakeholders relevantes</span><textarea className="project-hub-textarea" value={selectedPlan.stakeholders} onChange={(event) => updateCurrentPlan((current) => ({ ...current, stakeholders: event.target.value }))} disabled={!canEditPlan} /></label>
                      </div>
                      <div className="project-hub-chip-row">
                        {teamSummary.map((member) => <span key={member.id} className="project-hub-chip">{member.name} | {translateRole(member.role)}</span>)}
                        {teamSummary.length === 0 && <span className="project-hub-chip muted">Sin miembros asignados</span>}
                      </div>
                    </section>
                    )}

                    {showRiskSection && (
                    <section className="project-hub-section">
                      <div className="project-hub-section-title">Presupuesto y capacidad</div>
                      <div className="project-hub-grid two">
                        <label className="project-hub-field"><span>Presupuesto planificado (USD)</span><input type="number" value={selectedPlan.plannedBudget} onChange={(event) => updateCurrentPlan((current) => ({ ...current, plannedBudget: toSafeNumber(event.target.value) }))} disabled={!canEditPlan} /></label>
                        <label className="project-hub-field"><span>Presupuesto consumido (USD)</span><input type="number" value={selectedPlan.consumedBudget} onChange={(event) => updateCurrentPlan((current) => ({ ...current, consumedBudget: toSafeNumber(event.target.value) }))} disabled={!canEditPlan} /></label>
                        <label className="project-hub-field"><span>Horas planificadas</span><input type="number" value={selectedPlan.plannedHours} onChange={(event) => updateCurrentPlan((current) => ({ ...current, plannedHours: toSafeNumber(event.target.value) }))} disabled={!canEditPlan} /></label>
                        <label className="project-hub-field"><span>Horas consumidas</span><input type="number" value={selectedPlan.consumedHours} onChange={(event) => updateCurrentPlan((current) => ({ ...current, consumedHours: toSafeNumber(event.target.value) }))} disabled={!canEditPlan} /></label>
                        <label className="project-hub-field full"><span>Plan operativo de los proximos 7 dias</span><textarea className="project-hub-textarea" value={selectedPlan.nextSevenDays} onChange={(event) => updateCurrentPlan((current) => ({ ...current, nextSevenDays: event.target.value }))} disabled={!canEditPlan} /></label>
                      </div>
                      <div className="project-hub-summary-row">
                        <span>Variacion presupuesto: <strong>{formatCurrency(selectedPlan.plannedBudget - selectedPlan.consumedBudget)}</strong></span>
                        <span>Variacion horas: <strong>{selectedPlan.plannedHours - selectedPlan.consumedHours} h</strong></span>
                      </div>
                    </section>
                    )}

                    <section className="project-hub-section">
                      <div className="project-hub-section-title">Calendario de hitos</div>
                      <div className="project-hub-calendar-grid">
                        {milestoneCalendar.map((week) => (
                          <article key={week.label} className="project-hub-calendar-card"><div className="project-hub-calendar-week">{week.label}</div><div className="project-hub-calendar-count">{week.count}</div><div className="project-hub-calendar-caption">hitos</div></article>
                        ))}
                      </div>
                      <div className="project-hub-upcoming-list">
                        {upcomingMilestones.map((milestone) => <div key={milestone.id} className="project-hub-upcoming-item"><strong>{milestone.title}</strong> | {formatDate(milestone.dueDate)} | {translateMilestoneStatus(milestone.status)}</div>)}
                        {upcomingMilestones.length === 0 && <div className="project-hub-empty">No hay hitos con fecha definida.</div>}
                      </div>
                    </section>

                    <section className="project-hub-section">
                      <div className="project-hub-section-title">Hitos de ejecucion</div>
                      <div className="project-hub-item-list">
                        {selectedPlan.milestones.map((milestone) => (
                          <article key={milestone.id} className="project-hub-item-card">
                            <div className="project-hub-grid three">
                              <label className="project-hub-field"><span>Hito</span><input value={milestone.title} onChange={(event) => updateCurrentPlan((current) => ({ ...current, milestones: current.milestones.map((item) => item.id === milestone.id ? { ...item, title: event.target.value } : item) }))} disabled={!canEditPlan} /></label>
                              <label className="project-hub-field"><span>Responsable</span><input value={milestone.owner} onChange={(event) => updateCurrentPlan((current) => ({ ...current, milestones: current.milestones.map((item) => item.id === milestone.id ? { ...item, owner: event.target.value } : item) }))} disabled={!canEditPlan} /></label>
                              <label className="project-hub-field"><span>Fecha objetivo</span><input type="date" value={milestone.dueDate} onChange={(event) => updateCurrentPlan((current) => ({ ...current, milestones: current.milestones.map((item) => item.id === milestone.id ? { ...item, dueDate: event.target.value } : item) }))} disabled={!canEditPlan} /></label>
                            </div>
                            <div className="project-hub-grid two">
                              <label className="project-hub-field"><span>Estado</span><select value={milestone.status} onChange={(event) => updateCurrentPlan((current) => ({ ...current, milestones: current.milestones.map((item) => item.id === milestone.id ? { ...item, status: event.target.value as MilestoneStatus } : item) }))} disabled={!canEditPlan}><option value="PLANNED">Planificado</option><option value="IN_PROGRESS">En curso</option><option value="DONE">Completado</option><option value="BLOCKED">Bloqueado</option></select></label>
                              <label className="project-hub-field"><span>Notas</span><input value={milestone.notes} onChange={(event) => updateCurrentPlan((current) => ({ ...current, milestones: current.milestones.map((item) => item.id === milestone.id ? { ...item, notes: event.target.value } : item) }))} disabled={!canEditPlan} /></label>
                            </div>
                            {canEditPlan && <div className="project-hub-inline-actions"><button className="project-hub-btn-danger" onClick={() => updateCurrentPlan((current) => ({ ...current, milestones: current.milestones.filter((item) => item.id !== milestone.id) }))}>Eliminar hito</button></div>}
                          </article>
                        ))}
                      </div>
                      {canEditPlan && (
                        <div className="project-hub-add-box">
                          <div className="project-hub-grid three">
                            <input placeholder="Nuevo hito" value={newMilestone.title} onChange={(event) => setNewMilestone((current) => ({ ...current, title: event.target.value }))} />
                            <input placeholder="Responsable" value={newMilestone.owner} onChange={(event) => setNewMilestone((current) => ({ ...current, owner: event.target.value }))} />
                            <input type="date" value={newMilestone.dueDate} onChange={(event) => setNewMilestone((current) => ({ ...current, dueDate: event.target.value }))} />
                          </div>
                          <div className="project-hub-grid two">
                            <select value={newMilestone.status} onChange={(event) => setNewMilestone((current) => ({ ...current, status: event.target.value as MilestoneStatus }))}>
                              <option value="PLANNED">Planificado</option>
                              <option value="IN_PROGRESS">En curso</option>
                              <option value="DONE">Completado</option>
                              <option value="BLOCKED">Bloqueado</option>
                            </select>
                            <input placeholder="Notas del hito" value={newMilestone.notes} onChange={(event) => setNewMilestone((current) => ({ ...current, notes: event.target.value }))} />
                          </div>
                          <div className="project-hub-inline-actions"><button onClick={addMilestone}>Agregar hito</button></div>
                        </div>
                      )}
                    </section>

                    <section className="project-hub-section">
                      <div className="project-hub-section-title">Riesgos y mitigacion</div>
                      <div className="project-hub-item-list">
                        {selectedPlan.risks.map((risk) => (
                          <article key={risk.id} className="project-hub-item-card">
                            <div className="project-hub-grid two">
                              <label className="project-hub-field"><span>Riesgo</span><input value={risk.title} onChange={(event) => updateCurrentPlan((current) => ({ ...current, risks: current.risks.map((item) => item.id === risk.id ? { ...item, title: event.target.value } : item) }))} disabled={!canEditPlan} /></label>
                              <label className="project-hub-field"><span>Owner</span><input value={risk.owner} onChange={(event) => updateCurrentPlan((current) => ({ ...current, risks: current.risks.map((item) => item.id === risk.id ? { ...item, owner: event.target.value } : item) }))} disabled={!canEditPlan} /></label>
                            </div>
                            <div className="project-hub-grid three">
                              <label className="project-hub-field"><span>Probabilidad</span><select value={risk.probability} onChange={(event) => updateCurrentPlan((current) => ({ ...current, risks: current.risks.map((item) => item.id === risk.id ? { ...item, probability: event.target.value as RiskLevel } : item) }))} disabled={!canEditPlan}><option value="LOW">Baja</option><option value="MEDIUM">Media</option><option value="HIGH">Alta</option></select></label>
                              <label className="project-hub-field"><span>Impacto</span><select value={risk.impact} onChange={(event) => updateCurrentPlan((current) => ({ ...current, risks: current.risks.map((item) => item.id === risk.id ? { ...item, impact: event.target.value as RiskLevel } : item) }))} disabled={!canEditPlan}><option value="LOW">Bajo</option><option value="MEDIUM">Medio</option><option value="HIGH">Alto</option></select></label>
                              <label className="project-hub-field"><span>Estado</span><select value={risk.status} onChange={(event) => updateCurrentPlan((current) => ({ ...current, risks: current.risks.map((item) => item.id === risk.id ? { ...item, status: event.target.value as RiskStatus } : item) }))} disabled={!canEditPlan}><option value="OPEN">Abierto</option><option value="MITIGATED">Mitigado</option><option value="CLOSED">Cerrado</option></select></label>
                            </div>
                            <label className="project-hub-field"><span>Plan de mitigacion</span><textarea className="project-hub-textarea" value={risk.mitigation} onChange={(event) => updateCurrentPlan((current) => ({ ...current, risks: current.risks.map((item) => item.id === risk.id ? { ...item, mitigation: event.target.value } : item) }))} disabled={!canEditPlan} /></label>
                            {canEditPlan && <div className="project-hub-inline-actions"><button className="project-hub-btn-danger" onClick={() => updateCurrentPlan((current) => ({ ...current, risks: current.risks.filter((item) => item.id !== risk.id) }))}>Eliminar riesgo</button></div>}
                          </article>
                        ))}
                      </div>
                      {canEditPlan && (
                        <div className="project-hub-add-box">
                          <div className="project-hub-grid two">
                            <input placeholder="Nuevo riesgo" value={newRisk.title} onChange={(event) => setNewRisk((current) => ({ ...current, title: event.target.value }))} />
                            <input placeholder="Owner" value={newRisk.owner} onChange={(event) => setNewRisk((current) => ({ ...current, owner: event.target.value }))} />
                          </div>
                          <div className="project-hub-grid three">
                            <select value={newRisk.probability} onChange={(event) => setNewRisk((current) => ({ ...current, probability: event.target.value as RiskLevel }))}><option value="LOW">Probabilidad baja</option><option value="MEDIUM">Probabilidad media</option><option value="HIGH">Probabilidad alta</option></select>
                            <select value={newRisk.impact} onChange={(event) => setNewRisk((current) => ({ ...current, impact: event.target.value as RiskLevel }))}><option value="LOW">Impacto bajo</option><option value="MEDIUM">Impacto medio</option><option value="HIGH">Impacto alto</option></select>
                            <select value={newRisk.status} onChange={(event) => setNewRisk((current) => ({ ...current, status: event.target.value as RiskStatus }))}><option value="OPEN">Abierto</option><option value="MITIGATED">Mitigado</option><option value="CLOSED">Cerrado</option></select>
                          </div>
                          <textarea className="project-hub-textarea" placeholder="Mitigacion propuesta" value={newRisk.mitigation} onChange={(event) => setNewRisk((current) => ({ ...current, mitigation: event.target.value }))} />
                          <div className="project-hub-inline-actions"><button onClick={addRisk}>Agregar riesgo</button></div>
                        </div>
                      )}
                    </section>

                    <section className="project-hub-section">
                      <div className="project-hub-section-title">Checklist operativo</div>
                      <div className="project-hub-item-list">
                        {selectedPlan.tasks.map((task) => (
                          <article key={task.id} className="project-hub-item-card">
                            <div className="project-hub-task-row">
                              <label className="project-hub-task-check"><input type="checkbox" checked={task.done} onChange={(event) => updateCurrentPlan((current) => ({ ...current, tasks: current.tasks.map((item) => item.id === task.id ? { ...item, done: event.target.checked } : item) }))} disabled={!canEditPlan} /><span>{task.done ? "Completada" : "Pendiente"}</span></label>
                              {canEditPlan && <button className="project-hub-btn-danger" onClick={() => updateCurrentPlan((current) => ({ ...current, tasks: current.tasks.filter((item) => item.id !== task.id) }))}>Eliminar</button>}
                            </div>
                            <div className="project-hub-grid three">
                              <label className="project-hub-field"><span>Tarea</span><input value={task.title} onChange={(event) => updateCurrentPlan((current) => ({ ...current, tasks: current.tasks.map((item) => item.id === task.id ? { ...item, title: event.target.value } : item) }))} disabled={!canEditPlan} /></label>
                              <label className="project-hub-field"><span>Responsable</span><input value={task.owner} onChange={(event) => updateCurrentPlan((current) => ({ ...current, tasks: current.tasks.map((item) => item.id === task.id ? { ...item, owner: event.target.value } : item) }))} disabled={!canEditPlan} /></label>
                              <label className="project-hub-field"><span>Fecha limite</span><input type="date" value={task.dueDate} onChange={(event) => updateCurrentPlan((current) => ({ ...current, tasks: current.tasks.map((item) => item.id === task.id ? { ...item, dueDate: event.target.value } : item) }))} disabled={!canEditPlan} /></label>
                            </div>
                            <label className="project-hub-field"><span>Notas</span><input value={task.notes} onChange={(event) => updateCurrentPlan((current) => ({ ...current, tasks: current.tasks.map((item) => item.id === task.id ? { ...item, notes: event.target.value } : item) }))} disabled={!canEditPlan} /></label>
                          </article>
                        ))}
                        {selectedPlan.tasks.length === 0 && <div className="project-hub-empty">No hay tareas registradas en el checklist.</div>}
                      </div>
                      {canEditPlan && (
                        <div className="project-hub-add-box">
                          <div className="project-hub-grid three">
                            <input placeholder="Nueva tarea" value={newTask.title} onChange={(event) => setNewTask((current) => ({ ...current, title: event.target.value }))} />
                            <input placeholder="Responsable" value={newTask.owner} onChange={(event) => setNewTask((current) => ({ ...current, owner: event.target.value }))} />
                            <input type="date" value={newTask.dueDate} onChange={(event) => setNewTask((current) => ({ ...current, dueDate: event.target.value }))} />
                          </div>
                          <input placeholder="Notas de la tarea" value={newTask.notes} onChange={(event) => setNewTask((current) => ({ ...current, notes: event.target.value }))} />
                          <div className="project-hub-inline-actions"><button onClick={addTask}>Agregar tarea</button></div>
                        </div>
                      )}
                    </section>

                    <section className="project-hub-section">
                      <div className="project-hub-section-title">Contexto operativo del proyecto</div>
                      <div className="project-hub-grid two">
                        <div className="project-hub-context-box">
                          <div className="project-hub-context-title">Aprobaciones del proyecto</div>
                          {canViewApprovals ? (
                            <div className="project-hub-context-list">
                              {projectApprovals.slice(0, 8).map((approval) => <div key={approval.id} className="project-hub-context-item"><strong>{approval.title}</strong><span>{translateApprovalType(approval.type)} | {translateApprovalStatus(approval.status)}{approval.dueAt ? ` | vence ${formatDate(approval.dueAt)}` : ""}</span></div>)}
                              {projectApprovals.length === 0 && <div className="project-hub-empty">Sin aprobaciones registradas.</div>}
                            </div>
                          ) : <div className="project-hub-empty">Tu rol no tiene permiso `approvals:request` o `approvals:review`.</div>}
                        </div>

                        <div className="project-hub-context-box">
                          <div className="project-hub-context-title">Documentos asociados</div>
                          {canViewDocuments ? (
                            <div className="project-hub-context-list">
                              {projectDocuments.slice(0, 8).map((document) => <div key={document.id} className="project-hub-context-item"><strong><Link to={`/documents/${document.id}`}>{document.name}</Link></strong><span>{translateDocumentKind(document.kind)} | v{document.version} | {formatDateTime(document.createdAt)}</span></div>)}
                              {projectDocuments.length === 0 && <div className="project-hub-empty">Sin documentos cargados.</div>}
                            </div>
                          ) : <div className="project-hub-empty">Tu rol no tiene permiso `documents:view`.</div>}
                        </div>
                      </div>
                    </section>
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function buildDefaultExecutionPlan(project: ProjectDetailItem | null | undefined): ProjectExecutionPlan {
  const pm = project?.members.find((member) => member.membership.role === "PM")?.membership.user.name ?? "";
  const sponsor = project?.members.find((member) => member.membership.role === "SPONSOR")?.membership.user.name ?? "";
  const today = new Date();

  return {
    objective: project?.description ?? "Definir el impacto de negocio y resultado esperado.",
    scope: "Delimitar funcionalidades, procesos y equipos involucrados.",
    deliverables: "Plan maestro, entregables por fase, evidencias de cierre y transferencia.",
    successCriteria: "Cumplimiento de plazos, calidad y KPIs de adopcion.",
    assumptions: "Dependencias tecnicas, disponibilidad de equipo y aprobaciones clave.",
    sponsor,
    projectManager: pm,
    communicationCadence: "Comite semanal + estatus diario de ejecucion.",
    communicationChannel: "Teams + correo + tablero de seguimiento.",
    stakeholders: "Cliente, sponsor, PM, consultoria, finanzas y operaciones.",
    plannedBudget: 0,
    consumedBudget: 0,
    plannedHours: 0,
    consumedHours: 0,
    nextSevenDays: "Kickoff, refinamiento de alcance, planificacion fina y asignacion de responsables.",
    milestones: [
      { id: createLocalId(), title: "Kickoff y alineamiento", owner: pm, dueDate: toDateInput(addDays(today, 7)), status: "PLANNED", notes: "Alinear objetivos y governance." },
      { id: createLocalId(), title: "Entrega plan detallado", owner: pm, dueDate: toDateInput(addDays(today, 21)), status: "PLANNED", notes: "Plan de trabajo aprobado por sponsor." },
      { id: createLocalId(), title: "Cierre operativo", owner: sponsor, dueDate: toDateInput(addDays(today, 56)), status: "PLANNED", notes: "Validacion final y transferencia." },
    ],
    risks: [{ id: createLocalId(), title: "Retraso en decisiones de negocio", owner: sponsor, probability: "MEDIUM", impact: "HIGH", status: "OPEN", mitigation: "Definir comite de decisiones con SLA y escalamiento." }],
    tasks: [
      { id: createLocalId(), title: "Validar alcance con cliente", owner: pm, dueDate: toDateInput(addDays(today, 5)), done: false, notes: "" },
      { id: createLocalId(), title: "Configurar tablero de seguimiento", owner: pm, dueDate: toDateInput(addDays(today, 3)), done: false, notes: "" },
    ],
    updatedAt: new Date().toISOString(),
  };
}
function readExecutionPlansFromStorage(): Record<string, ProjectExecutionPlan> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(EXECUTION_PLANS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ProjectExecutionPlan>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeExecutionPlansToStorage(plans: Record<string, ProjectExecutionPlan>) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(EXECUTION_PLANS_KEY, JSON.stringify(plans));
}

function toSafeNumber(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function createLocalId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `local-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "-";
  return parsed.toLocaleDateString();
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "-";
  return parsed.toLocaleString();
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("es-CL", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

function translateProjectStatus(status: ProjectStatus | undefined): string {
  if (status === "DRAFT") return "Borrador";
  if (status === "ACTIVE") return "Activo";
  if (status === "ON_HOLD") return "En pausa";
  if (status === "COMPLETED") return "Completado";
  if (status === "CANCELLED") return "Cancelado";
  return "Activo";
}

function translateRole(role: ProjectRole): string {
  if (role === "CHANGE_MANAGER") return "Change Manager";
  if (role === "FINANZAS") return "Finanzas";
  if (role === "CLIENTE") return "Cliente";
  if (role === "CONSULTOR") return "Consultor";
  if (role === "SPONSOR") return "Sponsor";
  return role;
}

function translateMilestoneStatus(status: MilestoneStatus): string {
  if (status === "PLANNED") return "Planificado";
  if (status === "IN_PROGRESS") return "En curso";
  if (status === "DONE") return "Completado";
  return "Bloqueado";
}

function translateApprovalStatus(status: ApprovalStatus): string {
  if (status === "PENDING") return "Pendiente";
  if (status === "APPROVED") return "Aprobada";
  return "Rechazada";
}

function translateApprovalType(type: ApprovalType): string {
  if (type === "HOURS") return "Horas";
  if (type === "EXPENSE") return "Gasto";
  if (type === "SCOPE_CHANGE") return "Cambio alcance";
  return "Factura";
}

function translateDocumentKind(kind: DocumentKind): string {
  if (kind === "SOW") return "SOW";
  if (kind === "CHANGE_PLAN") return "Plan de cambio";
  if (kind === "MINUTES") return "Minuta";
  if (kind === "DELIVERABLE") return "Entregable";
  return "Otro";
}

function buildExecutionSummary(project: ProjectDetailItem, plan: ProjectExecutionPlan, approvals: ApprovalItem[], documents: DocumentItem[]): string {
  const lines: string[] = [];
  lines.push(`# Plan de ejecucion - ${project.name}`);
  lines.push("");
  lines.push(`- Estado: ${translateProjectStatus(project.status)}`);
  lines.push(`- Cliente: ${project.client?.name ?? "Sin cliente"}`);
  lines.push(`- Codigo: ${project.code ?? "Sin codigo"}`);
  lines.push(`- Actualizado: ${formatDateTime(plan.updatedAt)}`);
  lines.push("");
  lines.push("## Objetivo");
  lines.push(plan.objective || "-");
  lines.push("");
  lines.push("## Alcance");
  lines.push(plan.scope || "-");
  lines.push("");
  lines.push("## Entregables");
  lines.push(plan.deliverables || "-");
  lines.push("");
  lines.push("## Criterios de exito");
  lines.push(plan.successCriteria || "-");
  lines.push("");
  lines.push("## Gobernanza");
  lines.push(`- Sponsor: ${plan.sponsor || "-"}`);
  lines.push(`- PM: ${plan.projectManager || "-"}`);
  lines.push(`- Cadencia: ${plan.communicationCadence || "-"}`);
  lines.push(`- Canal: ${plan.communicationChannel || "-"}`);
  lines.push(`- Stakeholders: ${plan.stakeholders || "-"}`);
  lines.push("");
  lines.push("## Presupuesto y capacidad");
  lines.push(`- Presupuesto planificado: ${formatCurrency(plan.plannedBudget)}`);
  lines.push(`- Presupuesto consumido: ${formatCurrency(plan.consumedBudget)}`);
  lines.push(`- Horas planificadas: ${plan.plannedHours}`);
  lines.push(`- Horas consumidas: ${plan.consumedHours}`);
  lines.push("");
  lines.push("## Hitos");
  if (plan.milestones.length === 0) lines.push("- Sin hitos definidos.");
  for (const milestone of plan.milestones) {
    lines.push(`- ${milestone.title} | ${translateMilestoneStatus(milestone.status)} | ${formatDate(milestone.dueDate)} | Owner: ${milestone.owner || "-"}`);
  }
  lines.push("");
  lines.push("## Riesgos");
  if (plan.risks.length === 0) lines.push("- Sin riesgos registrados.");
  for (const risk of plan.risks) {
    lines.push(`- ${risk.title} | Prob: ${risk.probability} | Impacto: ${risk.impact} | Estado: ${risk.status} | Owner: ${risk.owner || "-"}`);
    if (risk.mitigation) lines.push(`  Mitigacion: ${risk.mitigation}`);
  }
  lines.push("");
  lines.push("## Checklist");
  if (plan.tasks.length === 0) lines.push("- Sin tareas.");
  for (const task of plan.tasks) {
    lines.push(`- [${task.done ? "x" : " "}] ${task.title} (${formatDate(task.dueDate)}) - ${task.owner || "-"}`);
  }
  lines.push("");
  lines.push("## Contexto operativo");
  lines.push(`- Aprobaciones registradas: ${approvals.length}`);
  lines.push(`- Aprobaciones pendientes: ${approvals.filter((item) => item.status === "PENDING").length}`);
  lines.push(`- Documentos asociados: ${documents.length}`);
  return lines.join("\n");
}

function slugify(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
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

function buildMilestoneCalendar(milestones: ProjectMilestone[]): Array<{ label: string; count: number }> {
  const weeks: Array<{ label: string; start: Date; end: Date; count: number }> = [];
  const now = new Date();
  const day = now.getDay();
  const offset = day === 0 ? -6 : 1 - day;
  const weekStart = addDays(now, offset);
  weekStart.setHours(0, 0, 0, 0);

  for (let i = 0; i < 6; i += 1) {
    const start = addDays(weekStart, i * 7);
    const end = addDays(start, 6);
    weeks.push({ label: `${start.getDate()}/${start.getMonth() + 1}`, start, end, count: 0 });
  }

  for (const milestone of milestones) {
    if (!milestone.dueDate) continue;
    const due = new Date(`${milestone.dueDate}T00:00:00`);
    if (Number.isNaN(due.getTime())) continue;
    const bucket = weeks.find((week) => due >= week.start && due <= week.end);
    if (bucket) bucket.count += 1;
  }

  return weeks.map((week) => ({ label: week.label, count: week.count }));
}
