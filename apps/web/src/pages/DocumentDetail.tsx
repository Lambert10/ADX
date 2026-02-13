import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api/client";
import { useAuth } from "../auth/AuthContext";

type DocumentKind = "SOW" | "CHANGE_PLAN" | "MINUTES" | "DELIVERABLE" | "OTHER";
type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED";

type DetailResponse = {
  document: {
    id: string;
    projectId: string;
    name: string;
    kind: DocumentKind;
    version: number;
    storagePath: string;
    metadata?: Record<string, unknown> | null;
    createdAt: string;
    updatedAt: string;
    template?: { id: string; name: string; kind: DocumentKind } | null;
    uploadedBy?: {
      id: string;
      role: string;
      user: { id: string; name: string; email: string };
    } | null;
    project: {
      id: string;
      name: string;
      code?: string | null;
      status: string;
      createdAt: string;
      updatedAt: string;
      client?: { id: string; name: string; code?: string | null } | null;
    };
  };
  approvals: Array<{
    id: string;
    type: string;
    title: string;
    status: ApprovalStatus;
    dueAt: string | null;
    createdAt: string;
  }>;
  projectDocuments: Array<{
    id: string;
    name: string;
    kind: DocumentKind;
    version: number;
    createdAt: string;
  }>;
};

type Milestone = {
  id: string;
  date: string;
  title: string;
  subtitle: string;
  category: "PROJECT" | "DOCUMENT" | "APPROVAL";
  highlight?: boolean;
};

type HttpError = {
  response?: {
    status?: number;
    data?: { error?: string };
  };
};

export default function DocumentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { logout } = useAuth();

  const [detail, setDetail] = useState<DetailResponse | null>(null);
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const milestones = useMemo(() => {
    if (!detail) return [];

    const list: Milestone[] = [];
    list.push({
      id: `project-created-${detail.document.project.id}`,
      date: detail.document.project.createdAt,
      title: "Inicio del proyecto",
      subtitle: detail.document.project.name,
      category: "PROJECT",
    });

    for (const doc of detail.projectDocuments) {
      list.push({
        id: `doc-${doc.id}`,
        date: doc.createdAt,
        title: doc.name,
        subtitle: `${translateDocumentKind(doc.kind)} | v${doc.version}`,
        category: "DOCUMENT",
        highlight: doc.id === detail.document.id,
      });
    }

    for (const approval of detail.approvals) {
      list.push({
        id: `approval-${approval.id}`,
        date: approval.dueAt ?? approval.createdAt,
        title: approval.title,
        subtitle: `${approval.type} | ${translateApprovalStatus(approval.status)}`,
        category: "APPROVAL",
      });
    }

    return list.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [detail]);

  const groupedMilestones = useMemo(() => {
    const map = new Map<string, Milestone[]>();
    for (const item of milestones) {
      const key = toDateKey(item.date);
      const current = map.get(key) ?? [];
      current.push(item);
      map.set(key, current);
    }
    return map;
  }, [milestones]);

  async function load() {
    if (!id) return;
    setLoading(true);
    setError("");

    try {
      const response = await api.get<DetailResponse>(`/documents/${id}/detail`);
      setDetail(response.data);
      setMonth(startOfMonth(new Date(response.data.document.createdAt)));
    } catch (err: unknown) {
      const details = err as HttpError;
      if (details.response?.status === 401) {
        logout();
        navigate("/login");
        return;
      }
      if (details.response?.status === 404) {
        setError("Documento no encontrado o sin acceso.");
        return;
      }
      setError(details.response?.data?.error ?? "No se pudo cargar detalle del documento");
    } finally {
      setLoading(false);
    }
  }

  async function download() {
    if (!detail) return;
    try {
      const response = await api.get(`/documents/file/${detail.document.id}`, { responseType: "blob" });
      const url = window.URL.createObjectURL(response.data);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = detail.document.name;
      anchor.click();
      window.URL.revokeObjectURL(url);
    } catch {
      setError("No se pudo descargar el documento");
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const calendarDays = useMemo(() => buildCalendarDays(month), [month]);

  return (
    <div style={{ padding: 24, display: "grid", gap: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <div style={{ fontWeight: 900, fontSize: 24 }}>Detalle de documento</div>
          <div style={{ color: "#51627e", fontSize: 13 }}>
            Vista completa con informacion del documento y calendario de hitos del proyecto
          </div>
        </div>
        <button onClick={() => navigate(-1)} style={{ padding: "8px 12px" }}>
          Volver
        </button>
      </div>

      {loading && <div>Cargando...</div>}
      {error && <div style={{ color: "#b91c1c" }}>{error}</div>}

      {!loading && !error && detail && (
        <>
          <section style={{ border: "1px solid #d7e2f3", borderRadius: 14, padding: 12, background: "rgba(255,255,255,0.86)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "start" }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: 22 }}>{detail.document.name}</div>
                <div style={{ color: "#51627e", marginTop: 4 }}>
                  {translateDocumentKind(detail.document.kind)} | v{detail.document.version} |{" "}
                  <Link to={`/projects/${detail.document.project.id}`}>{detail.document.project.name}</Link>
                </div>
                <div style={{ color: "#7d8ba3", fontSize: 12, marginTop: 5 }}>
                  Cliente: {detail.document.project.client?.name ?? "Sin cliente"} | Estado proyecto:{" "}
                  {detail.document.project.status}
                </div>
                <div style={{ color: "#7d8ba3", fontSize: 12, marginTop: 2 }}>
                  Subido por: {detail.document.uploadedBy?.user.name ?? "Sistema"} |{" "}
                  {new Date(detail.document.createdAt).toLocaleString()}
                </div>
                <div style={{ color: "#9ca3af", fontSize: 11, marginTop: 4 }}>{detail.document.storagePath}</div>
              </div>
              <button onClick={() => void download()} style={{ padding: "8px 12px", height: "fit-content" }}>
                Descargar
              </button>
            </div>
          </section>

          <section style={{ border: "1px solid #d7e2f3", borderRadius: 14, padding: 12, background: "rgba(255,255,255,0.86)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <div style={{ fontWeight: 800 }}>Calendario de hitos del proyecto</div>
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={() => setMonth(addMonths(month, -1))} style={{ padding: "6px 10px" }}>
                  Mes anterior
                </button>
                <div style={{ fontWeight: 700, alignSelf: "center" }}>
                  {month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
                </div>
                <button onClick={() => setMonth(addMonths(month, 1))} style={{ padding: "6px 10px" }}>
                  Mes siguiente
                </button>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 6, marginBottom: 6 }}>
              {["Dom", "Lun", "Mar", "Mie", "Jue", "Vie", "Sab"].map((day) => (
                <div key={day} style={{ fontSize: 12, color: "#51627e", fontWeight: 700 }}>
                  {day}
                </div>
              ))}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 6 }}>
              {calendarDays.map((day) => {
                const key = toDateKey(day.date.toISOString());
                const events = groupedMilestones.get(key) ?? [];
                const isCurrentMonth = day.date.getMonth() === month.getMonth();
                return (
                  <div
                    key={key}
                    style={{
                      minHeight: 90,
                      border: "1px solid #edf2fb",
                      borderRadius: 10,
                      padding: 6,
                      background: isCurrentMonth ? "rgba(255,255,255,0.72)" : "rgba(245,248,255,0.6)",
                    }}
                  >
                    <div style={{ fontSize: 11, color: isCurrentMonth ? "#51627e" : "#9ca3af", marginBottom: 4 }}>
                      {day.date.getDate()}
                    </div>
                    <div style={{ display: "grid", gap: 3 }}>
                      {events.slice(0, 3).map((event) => (
                        <div
                          key={event.id}
                          title={`${event.title} | ${event.subtitle}`}
                          style={{
                            fontSize: 10,
                            borderRadius: 8,
                            padding: "2px 5px",
                            color: "#0b1d3b",
                            border: "1px solid rgba(11,29,59,0.15)",
                            background: event.highlight
                              ? "rgba(0,168,232,0.22)"
                              : event.category === "APPROVAL"
                                ? "rgba(255,180,81,0.2)"
                                : event.category === "PROJECT"
                                  ? "rgba(155,205,255,0.22)"
                                  : "rgba(16,185,129,0.18)",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {event.title}
                        </div>
                      ))}
                      {events.length > 3 && <div style={{ fontSize: 10, color: "#7d8ba3" }}>+{events.length - 3} mas</div>}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section style={{ border: "1px solid #d7e2f3", borderRadius: 14, padding: 12, background: "rgba(255,255,255,0.86)" }}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>Timeline de hitos</div>
            <div style={{ display: "grid", gap: 8 }}>
              {milestones.map((item) => (
                <article
                  key={item.id}
                  style={{
                    border: "1px solid #edf2fb",
                    borderRadius: 10,
                    padding: 10,
                    background: item.highlight ? "rgba(0,168,232,0.12)" : "rgba(255,255,255,0.72)",
                  }}
                >
                  <div style={{ fontWeight: 700 }}>{item.title}</div>
                  <div style={{ color: "#51627e", fontSize: 12 }}>{item.subtitle}</div>
                  <div style={{ color: "#7d8ba3", fontSize: 11 }}>{new Date(item.date).toLocaleString()}</div>
                </article>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function translateDocumentKind(kind: DocumentKind): string {
  switch (kind) {
    case "SOW":
      return "Declaracion de Trabajo";
    case "CHANGE_PLAN":
      return "Plan de Cambio";
    case "MINUTES":
      return "Acta / Minuta";
    case "DELIVERABLE":
      return "Entregable";
    case "OTHER":
      return "Otro";
    default:
      return kind;
  }
}

function translateApprovalStatus(status: ApprovalStatus): string {
  if (status === "PENDING") return "Pendiente";
  if (status === "APPROVED") return "Aprobada";
  return "Rechazada";
}

function toDateKey(value: string): string {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addMonths(date: Date, delta: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + delta, 1);
}

function buildCalendarDays(month: Date): Array<{ date: Date }> {
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1);
  const lastDay = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const startOffset = firstDay.getDay();
  const daysInMonth = lastDay.getDate();

  const grid: Array<{ date: Date }> = [];
  for (let i = 0; i < startOffset; i += 1) {
    grid.push({ date: new Date(month.getFullYear(), month.getMonth(), i - startOffset + 1) });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    grid.push({ date: new Date(month.getFullYear(), month.getMonth(), day) });
  }
  while (grid.length % 7 !== 0) {
    const nextDay = grid.length - (startOffset + daysInMonth) + 1;
    grid.push({ date: new Date(month.getFullYear(), month.getMonth() + 1, nextDay) });
  }
  return grid;
}
