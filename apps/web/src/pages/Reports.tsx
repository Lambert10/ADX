import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { useWorkspaceSettings } from "../settings/WorkspaceSettingsContext";

type ProjectStatus = "DRAFT" | "ACTIVE" | "ON_HOLD" | "COMPLETED" | "CANCELLED";

type PortfolioRow = {
  projectId: string;
  projectName: string;
  projectCode: string | null;
  projectStatus: ProjectStatus;
  clientName: string;
  approvalsTotal: number;
  approvalsPending: number;
  documentsTotal: number;
  createdAt: string;
};

type ProjectOption = {
  id: string;
  name: string;
  client?: { id: string; name: string } | null;
};

type HttpError = {
  response?: {
    status?: number;
    data?: { error?: string };
  };
};

export default function ReportsPage() {
  const navigate = useNavigate();
  const { logout, hasPermission } = useAuth();
  const { settings } = useWorkspaceSettings();

  const [rows, setRows] = useState<PortfolioRow[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [statusFilter, setStatusFilter] = useState<ProjectStatus | "">("");
  const [clientFilter, setClientFilter] = useState("");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const clientOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string }>();
    for (const project of projects) {
      if (project.client?.id) {
        map.set(project.client.id, project.client);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [projects]);

  const summary = useMemo(() => {
    const totals = rows.reduce(
      (acc, row) => {
        acc.approvals += row.approvalsTotal;
        acc.pending += row.approvalsPending;
        acc.documents += row.documentsTotal;
        return acc;
      },
      { approvals: 0, pending: 0, documents: 0 }
    );

    const byStatus = rows.reduce<Record<ProjectStatus, number>>(
      (acc, row) => {
        acc[row.projectStatus] += 1;
        return acc;
      },
      { DRAFT: 0, ACTIVE: 0, ON_HOLD: 0, COMPLETED: 0, CANCELLED: 0 }
    );

    const byClient = rows.reduce<Map<string, number>>((acc, row) => {
      acc.set(row.clientName, (acc.get(row.clientName) ?? 0) + 1);
      return acc;
    }, new Map<string, number>());

    const topClients = Array.from(byClient.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    return { totals, byStatus, topClients };
  }, [rows]);

  function buildParams() {
    return {
      status: statusFilter || undefined,
      clientId: clientFilter || undefined,
      createdFrom: createdFrom ? `${createdFrom}T00:00:00.000` : undefined,
      createdTo: createdTo ? `${createdTo}T23:59:59.999` : undefined,
    };
  }

  async function load() {
    setLoading(true);
    setError("");

    try {
      const [portfolioRes, projectsRes] = await Promise.all([
        api.get<PortfolioRow[]>("/reports/portfolio", { params: buildParams() }),
        api.get<ProjectOption[]>("/projects"),
      ]);
      setRows(portfolioRes.data ?? []);
      setProjects(projectsRes.data ?? []);
    } catch (err: unknown) {
      const details = err as HttpError;
      if (details.response?.status === 401) {
        logout();
        navigate("/login");
        return;
      }
      setError(details.response?.data?.error ?? "No se pudo cargar reporteria");
    } finally {
      setLoading(false);
    }
  }

  async function exportFile(format: "csv" | "xlsx") {
    if (!hasPermission("reports:export")) {
      setError("No tienes permisos para exportar reportes");
      return;
    }

    setBusy(true);
    setError("");

    try {
      const response = await api.get(`/reports/portfolio/export.${format}`, {
        params: buildParams(),
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(response.data);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `portfolio-report.${format}`;
      anchor.click();
      window.URL.revokeObjectURL(url);
    } catch (err: unknown) {
      const details = err as HttpError;
      setError(details.response?.data?.error ?? "No se pudo exportar el reporte");
    } finally {
      setBusy(false);
    }
  }

  function clearFilters() {
    setStatusFilter("");
    setClientFilter("");
    setCreatedFrom("");
    setCreatedTo("");
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, clientFilter, createdFrom, createdTo]);

  useEffect(() => {
    if (statusFilter) return;
    if (settings.reports.defaultStatusFilter !== "ALL") {
      setStatusFilter(settings.reports.defaultStatusFilter);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.reports.defaultStatusFilter]);

  return (
    <div style={{ padding: 24, display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
        <div>
          <div style={{ fontWeight: 900, fontSize: 26 }}>Reporteria</div>
          <div style={{ color: "#51627e", fontSize: 13 }}>
            Vista consolidada del portafolio por cliente, estado y carga operacional
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {hasPermission("reports:export") && (
            <>
              <button onClick={() => void exportFile("csv")} disabled={busy} style={{ padding: "8px 12px" }}>
                Exportar CSV
              </button>
              <button onClick={() => void exportFile("xlsx")} disabled={busy} style={{ padding: "8px 12px" }}>
                Exportar XLSX
              </button>
              <button
                onClick={() => void exportFile(settings.reports.defaultExportFormat)}
                disabled={busy}
                style={{ padding: "8px 12px" }}
              >
                Exportar por defecto ({settings.reports.defaultExportFormat.toUpperCase()})
              </button>
            </>
          )}
          <button onClick={() => void load()} disabled={busy} style={{ padding: "8px 12px" }}>
            Refrescar
          </button>
        </div>
      </div>

      <div style={{ border: "1px solid #d7e2f3", borderRadius: 14, padding: 12, background: "rgba(255,255,255,0.82)" }}>
        <div style={{ fontWeight: 800, marginBottom: 8 }}>Filtros</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8 }}>
          <select value={statusFilter} onChange={(event) => setStatusFilter((event.target.value || "") as ProjectStatus | "")}>
            <option value="">Todos los estados</option>
            <option value="DRAFT">Draft</option>
            <option value="ACTIVE">Active</option>
            <option value="ON_HOLD">On hold</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>

          <select value={clientFilter} onChange={(event) => setClientFilter(event.target.value)}>
            <option value="">Todos los clientes</option>
            {clientOptions.map((client) => (
              <option key={client.id} value={client.id}>
                {client.name}
              </option>
            ))}
          </select>

          <input type="date" value={createdFrom} onChange={(event) => setCreatedFrom(event.target.value)} />
          <input type="date" value={createdTo} onChange={(event) => setCreatedTo(event.target.value)} />
          <button onClick={clearFilters} disabled={busy}>
            Limpiar filtros
          </button>
        </div>
      </div>

      {loading && <div>Cargando...</div>}
      {error && <div style={{ color: "#b91c1c" }}>{error}</div>}

      {!loading && !error && (
        <>
          <div className="kpi-grid">
            <MetricCard label="Proyectos filtrados" value={rows.length} />
            <MetricCard label="Aprobaciones totales" value={summary.totals.approvals} />
            <MetricCard label="Aprobaciones pendientes" value={summary.totals.pending} />
            <MetricCard label="Documentos" value={summary.totals.documents} />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <section style={{ border: "1px solid #d7e2f3", borderRadius: 14, padding: 12, background: "rgba(255,255,255,0.82)" }}>
              <div style={{ fontWeight: 800, marginBottom: 8 }}>Distribucion por estado</div>
              <div style={{ display: "grid", gap: 6 }}>
                {(
                  [
                    ["DRAFT", "Draft"],
                    ["ACTIVE", "Active"],
                    ["ON_HOLD", "On hold"],
                    ["COMPLETED", "Completed"],
                    ["CANCELLED", "Cancelled"],
                  ] as Array<[ProjectStatus, string]>
                ).map(([status, label]) => (
                  <div
                    key={status}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      borderBottom: "1px solid #edf2fb",
                      paddingBottom: 5,
                    }}
                  >
                    <span>{label}</span>
                    <span style={{ fontWeight: 700 }}>{summary.byStatus[status]}</span>
                  </div>
                ))}
              </div>
            </section>

            <section style={{ border: "1px solid #d7e2f3", borderRadius: 14, padding: 12, background: "rgba(255,255,255,0.82)" }}>
              <div style={{ fontWeight: 800, marginBottom: 8 }}>Top clientes (proyectos)</div>
              <div style={{ display: "grid", gap: 6 }}>
                {summary.topClients.map((item) => (
                  <div
                    key={item.name}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      borderBottom: "1px solid #edf2fb",
                      paddingBottom: 5,
                    }}
                  >
                    <span>{item.name}</span>
                    <span style={{ fontWeight: 700 }}>{item.count}</span>
                  </div>
                ))}
                {summary.topClients.length === 0 && <div style={{ color: "#51627e" }}>Sin datos para el filtro.</div>}
              </div>
            </section>
          </div>

          <section style={{ border: "1px solid #d7e2f3", borderRadius: 14, padding: 12, background: "rgba(255,255,255,0.86)" }}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>Detalle portfolio</div>
            <div style={{ display: "grid", gap: 8 }}>
              {rows.map((row) => (
                <article
                  key={row.projectId}
                  style={{ border: "1px solid #edf2fb", borderRadius: 10, padding: 10, background: "rgba(255,255,255,0.72)" }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                    <div>
                      <div style={{ fontWeight: 800 }}>
                        <Link to={`/projects/${row.projectId}`}>{row.projectName}</Link>
                      </div>
                      <div style={{ color: "#51627e", fontSize: 12 }}>
                        Cliente: {row.clientName} | Estado: {translateStatus(row.projectStatus)}
                        {row.projectCode ? ` | Codigo: ${row.projectCode}` : ""}
                      </div>
                    </div>
                    <div style={{ color: "#7d8ba3", fontSize: 12 }}>
                      {new Date(row.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 6, color: "#51627e", fontSize: 12 }}>
                    <span>Aprobaciones: {row.approvalsTotal}</span>
                    <span>Pendientes: {row.approvalsPending}</span>
                    <span>Documentos: {row.documentsTotal}</span>
                  </div>
                </article>
              ))}
              {rows.length === 0 && (
                <div style={{ color: "#51627e", border: "1px dashed #bbcced", borderRadius: 10, padding: 10 }}>
                  No hay resultados para los filtros seleccionados.
                </div>
              )}
            </div>
          </section>
        </>
      )}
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

function translateStatus(status: ProjectStatus): string {
  switch (status) {
    case "DRAFT":
      return "Draft";
    case "ACTIVE":
      return "Active";
    case "ON_HOLD":
      return "On hold";
    case "COMPLETED":
      return "Completed";
    case "CANCELLED":
      return "Cancelled";
    default:
      return status;
  }
}
