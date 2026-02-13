import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { useWorkspaceSettings } from "../settings/WorkspaceSettingsContext";

type ProjectOption = {
  id: string;
  name: string;
  code?: string | null;
};

type AuditLogItem = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  previousData?: unknown;
  newData?: unknown;
  metadata?: unknown;
  createdAt: string;
  actor?: {
    id: string;
    role: string;
    user: { id: string; name: string; email: string };
  } | null;
  project?: {
    id: string;
    name: string;
    code?: string | null;
  } | null;
};

type HttpError = {
  response?: {
    status?: number;
    data?: { error?: string };
  };
};

export default function AuditPage() {
  const navigate = useNavigate();
  const { logout, hasPermission } = useAuth();
  const { settings } = useWorkspaceSettings();

  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const [projectFilter, setProjectFilter] = useState("");
  const [entityFilter, setEntityFilter] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [actorFilter, setActorFilter] = useState("");
  const [fromFilter, setFromFilter] = useState("");
  const [toFilter, setToFilter] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const filteredLogs = useMemo(() => {
    const actorTerm = actorFilter.trim().toLowerCase();
    if (!actorTerm) return logs;

    return logs.filter((item) => {
      const actorName = item.actor?.user?.name?.toLowerCase() ?? "";
      const actorEmail = item.actor?.user?.email?.toLowerCase() ?? "";
      const actorRole = item.actor?.role?.toLowerCase() ?? "";
      return actorName.includes(actorTerm) || actorEmail.includes(actorTerm) || actorRole.includes(actorTerm);
    });
  }, [actorFilter, logs]);

  const entitySummary = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of filteredLogs) {
      map.set(item.entityType, (map.get(item.entityType) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([entity, count]) => ({ entity, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [filteredLogs]);

  const topActors = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    for (const item of filteredLogs) {
      const key = item.actor?.id ?? "system";
      const label = item.actor?.user?.name
        ? `${item.actor.user.name} (${item.actor.role})`
        : "Sistema";
      const prev = map.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        map.set(key, { label, count: 1 });
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [filteredLogs]);

  const latestEvent = filteredLogs[0]?.createdAt ?? null;

  async function load() {
    if (!hasPermission("audit:view")) {
      setLoading(false);
      setLogs([]);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const [projectsRes, logsRes] = await Promise.all([
        api.get<ProjectOption[]>("/projects"),
        api.get<AuditLogItem[]>("/audit", {
          params: {
            projectId: projectFilter || undefined,
            entityType: entityFilter || undefined,
            action: actionFilter || undefined,
            createdFrom: fromFilter ? `${fromFilter}T00:00:00.000` : undefined,
            createdTo: toFilter ? `${toFilter}T23:59:59.999` : undefined,
          },
        }),
      ]);

      setProjects(projectsRes.data ?? []);
      setLogs(logsRes.data ?? []);
      setExpanded({});
    } catch (err: unknown) {
      const details = err as HttpError;
      if (details.response?.status === 401) {
        logout();
        navigate("/login");
        return;
      }
      if (details.response?.status === 403) {
        setLogs([]);
        setError("No tienes permisos para ver auditoria.");
        return;
      }
      setError(details.response?.data?.error ?? "No se pudo cargar auditoria");
    } finally {
      setLoading(false);
    }
  }

  function clearFilters() {
    setProjectFilter("");
    setEntityFilter("");
    setActionFilter("");
    setActorFilter("");
    setFromFilter("");
    setToFilter("");
  }

  function toggleExpand(id: string) {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function exportCsv() {
    const header = [
      "Timestamp",
      "Action",
      "EntityType",
      "EntityId",
      "Project",
      "Actor",
      "ActorEmail",
      "ActorRole",
    ];

    const rows = filteredLogs.map((item) => [
      new Date(item.createdAt).toISOString(),
      escapeCsv(item.action),
      escapeCsv(item.entityType),
      escapeCsv(item.entityId),
      escapeCsv(item.project?.name ?? ""),
      escapeCsv(item.actor?.user?.name ?? "Sistema"),
      escapeCsv(item.actor?.user?.email ?? ""),
      escapeCsv(item.actor?.role ?? ""),
    ]);

    const csv = [header.join(","), ...rows.map((line) => line.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `audit-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    window.URL.revokeObjectURL(url);
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectFilter, entityFilter, actionFilter, fromFilter, toFilter]);

  useEffect(() => {
    if (!entityFilter && settings.audit.defaultEntityTypeFilter) {
      setEntityFilter(settings.audit.defaultEntityTypeFilter);
    }
    if (!actionFilter && settings.audit.defaultActionFilter) {
      setActionFilter(settings.audit.defaultActionFilter);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.audit.defaultEntityTypeFilter, settings.audit.defaultActionFilter]);

  return (
    <div style={{ padding: 24, display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <div>
          <div style={{ fontWeight: 900, fontSize: 26 }}>Auditoria</div>
          <div style={{ color: "#51627e", fontSize: 13 }}>
            Historial de cambios, evidencias y trazabilidad operativa del tenant
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={() => void load()} style={{ padding: "8px 12px" }}>
            Refrescar
          </button>
          <button onClick={exportCsv} disabled={filteredLogs.length === 0} style={{ padding: "8px 12px" }}>
            Exportar CSV
          </button>
        </div>
      </div>

      {!hasPermission("audit:view") && (
        <div style={{ color: "#51627e", border: "1px dashed #bbcced", borderRadius: 10, padding: 12 }}>
          Tu rol no tiene permiso `audit:view`.
        </div>
      )}

      {hasPermission("audit:view") && (
        <>
          <section style={{ border: "1px solid #d7e2f3", borderRadius: 14, padding: 12, background: "rgba(255,255,255,0.82)" }}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>Filtros</div>
            <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 1fr 1fr 1fr 1fr auto", gap: 8 }}>
              <select value={projectFilter} onChange={(event) => setProjectFilter(event.target.value)}>
                <option value="">Todos los proyectos</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
              <input
                placeholder="Entidad (Project, Document...)"
                value={entityFilter}
                onChange={(event) => setEntityFilter(event.target.value)}
              />
              <input
                placeholder="Accion (create, update...)"
                value={actionFilter}
                onChange={(event) => setActionFilter(event.target.value)}
              />
              <input
                placeholder="Actor (nombre/correo/rol)"
                value={actorFilter}
                onChange={(event) => setActorFilter(event.target.value)}
              />
              <input type="date" value={fromFilter} onChange={(event) => setFromFilter(event.target.value)} />
              <input type="date" value={toFilter} onChange={(event) => setToFilter(event.target.value)} />
              <button onClick={clearFilters}>Limpiar</button>
            </div>
          </section>

          {loading && <div>Cargando...</div>}
          {error && <div style={{ color: "#b91c1c" }}>{error}</div>}

          {!loading && !error && (
            <>
              <div className="kpi-grid">
                <MetricCard label="Eventos filtrados" value={filteredLogs.length} />
                <MetricCard
                  label="Ultimo evento"
                  value={latestEvent ? 1 : 0}
                  subtitle={latestEvent ? new Date(latestEvent).toLocaleString() : "Sin eventos"}
                />
                <MetricCard
                  label="Entidades activas"
                  value={entitySummary.length}
                  subtitle={
                    entitySummary.length
                      ? entitySummary.map((item) => `${item.entity} (${item.count})`).join(" | ")
                      : "Sin datos"
                  }
                />
                <MetricCard
                  label="Actores activos"
                  value={topActors.length}
                  subtitle={
                    topActors.length
                      ? topActors.map((item) => `${item.label} (${item.count})`).join(" | ")
                      : "Sin datos"
                  }
                />
              </div>

              <section
                style={{
                  border: "1px solid #d7e2f3",
                  borderRadius: 14,
                  padding: 12,
                  background: "rgba(255,255,255,0.86)",
                  display: "grid",
                  gap: 8,
                }}
              >
                <div style={{ fontWeight: 800 }}>Timeline de auditoria</div>

                {filteredLogs.map((item) => (
                  <article
                    key={item.id}
                    style={{
                      border: "1px solid #edf2fb",
                      borderRadius: 10,
                      padding: 10,
                      background: "rgba(255,255,255,0.72)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                      <div>
                        <div style={{ fontWeight: 700 }}>
                          {item.action} ({item.entityType})
                        </div>
                        <div style={{ color: "#51627e", fontSize: 12 }}>
                          Entidad: {item.entityId}
                          {item.project ? (
                            <>
                              {" "}
                              | Proyecto: <Link to={`/projects/${item.project.id}`}>{item.project.name}</Link>
                            </>
                          ) : (
                            " | Proyecto: N/A"
                          )}
                        </div>
                        <div style={{ color: "#7d8ba3", fontSize: 12 }}>
                          Actor: {item.actor?.user?.name ?? "Sistema"} ({item.actor?.role ?? "SYSTEM"}) |{" "}
                          {item.actor?.user?.email ?? "-"}
                        </div>
                      </div>
                      <div style={{ color: "#7d8ba3", fontSize: 12 }}>{new Date(item.createdAt).toLocaleString()}</div>
                    </div>

                    <div style={{ marginTop: 8, display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button onClick={() => toggleExpand(item.id)} style={{ padding: "6px 10px" }}>
                        {expanded[item.id] ? "Ocultar detalle" : "Ver detalle"}
                      </button>
                    </div>

                    {expanded[item.id] && (
                      <div
                        style={{
                          marginTop: 8,
                          display: "grid",
                          gap: 8,
                          gridTemplateColumns: "1fr 1fr 1fr",
                        }}
                      >
                        <JsonBlock title="previousData" value={item.previousData} />
                        <JsonBlock title="newData" value={item.newData} />
                        <JsonBlock title="metadata" value={item.metadata} />
                      </div>
                    )}
                  </article>
                ))}

                {filteredLogs.length === 0 && (
                  <div style={{ color: "#51627e", border: "1px dashed #bbcced", borderRadius: 10, padding: 10 }}>
                    Sin eventos para los filtros seleccionados.
                  </div>
                )}
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}

function MetricCard({ label, value, subtitle }: { label: string; value: number; subtitle?: string }) {
  return (
    <div className="kpi-card audit-kpi-card">
      <div className="kpi-card-label">{label}</div>
      <div className="kpi-card-value">{value}</div>
      {subtitle && <div className="audit-kpi-subtitle">{subtitle}</div>}
    </div>
  );
}

function JsonBlock({ title, value }: { title: string; value: unknown }) {
  return (
    <div style={{ border: "1px solid #edf2fb", borderRadius: 8, background: "rgba(245,249,255,0.9)", overflow: "hidden" }}>
      <div style={{ fontWeight: 700, fontSize: 12, padding: "6px 8px", borderBottom: "1px solid #edf2fb", color: "#3d4f6a" }}>
        {title}
      </div>
      <pre
        style={{
          margin: 0,
          fontSize: 11,
          lineHeight: 1.45,
          padding: 8,
          color: "#233b5e",
          maxHeight: 240,
          overflow: "auto",
          whiteSpace: "pre-wrap",
          wordBreak: "break-word",
          fontFamily: "\"JetBrains Mono\", monospace",
        }}
      >
        {formatJson(value)}
      </pre>
    </div>
  );
}

function formatJson(value: unknown): string {
  if (value === null || value === undefined) return "null";
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function escapeCsv(value: string): string {
  return `"${value.replace(/"/g, "\"\"")}"`;
}
