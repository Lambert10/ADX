import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api/client";
import { useAuth } from "../auth/AuthContext";

type Project = {
  id: string;
  name: string;
  code?: string | null;
  description?: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
  client?: { id: string; name: string; code?: string | null } | null;
};

type DocumentItem = {
  id: string;
  name: string;
  kind: DocumentKind;
  version: number;
  storagePath: string;
  createdAt: string;
};

type DocumentKind = "SOW" | "CHANGE_PLAN" | "MINUTES" | "DELIVERABLE" | "OTHER";

type WorkflowStage = {
  order: number;
  role: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  note?: string | null;
};

type ApprovalPayload = {
  workflow?: {
    currentStep: number;
    stages: WorkflowStage[];
  };
};

type ApprovalItem = {
  id: string;
  type: string;
  title: string;
  status: string;
  dueAt: string | null;
  createdAt: string;
  evidenceUrl?: string | null;
  payload?: ApprovalPayload;
};

type AuditItem = {
  id: string;
  action: string;
  entityType: string;
  createdAt: string;
  actor?: {
    role: string;
    user: { name: string; email: string };
  } | null;
};

type HttpError = {
  response?: {
    status?: number;
    data?: { error?: string };
  };
};

export default function ProjectDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { logout, hasPermission } = useAuth();

  const [project, setProject] = useState<Project | null>(null);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditItem[]>([]);

  const [docName, setDocName] = useState("");
  const [docKind, setDocKind] = useState<DocumentKind>("DELIVERABLE");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [editingDocumentId, setEditingDocumentId] = useState("");
  const [editingDocumentName, setEditingDocumentName] = useState("");
  const [editingDocumentKind, setEditingDocumentKind] = useState<DocumentKind>("DELIVERABLE");

  const [approvalAmount, setApprovalAmount] = useState("");
  const [approvalHours, setApprovalHours] = useState("");
  const [selectedApprovalId, setSelectedApprovalId] = useState("");
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const pendingApprovals = useMemo(
    () => approvals.filter((approval) => approval.status === "PENDING"),
    [approvals]
  );

  async function load() {
    if (!id) {
      return;
    }

    setLoading(true);
    setError("");

    try {
      const [projectRes, documentsRes, approvalsRes] = await Promise.all([
        api.get<Project>(`/projects/${id}`),
        api.get<DocumentItem[]>(`/documents/project/${id}`),
        api.get<ApprovalItem[]>("/approvals", { params: { projectId: id } }),
      ]);
      setProject(projectRes.data);
      setDocuments(documentsRes.data ?? []);
      setApprovals(approvalsRes.data ?? []);
      if (hasPermission("audit:view")) {
        const auditRes = await api.get<AuditItem[]>("/audit", { params: { projectId: id } });
        setAuditLogs(auditRes.data ?? []);
      } else {
        setAuditLogs([]);
      }
    } catch (err: unknown) {
      const details = err as HttpError;
      if (details.response?.status === 401) {
        logout();
        navigate("/login");
        return;
      }
      if (details.response?.status === 404) {
        setError("Proyecto no encontrado.");
        return;
      }
      setError(details.response?.data?.error ?? "No se pudo cargar el proyecto");
    } finally {
      setLoading(false);
    }
  }

  async function createApproval(type: "HOURS" | "EXPENSE" | "SCOPE_CHANGE" | "INVOICE") {
    if (!id) return;
    setBusy(true);
    try {
      await api.post("/approvals", {
        projectId: id,
        type,
        title: `Solicitud ${type} ${new Date().toLocaleDateString()}`,
        amount: approvalAmount ? Number(approvalAmount) : undefined,
        hours: approvalHours ? Number(approvalHours) : undefined,
      });
      setApprovalAmount("");
      setApprovalHours("");
      await load();
    } catch (err: unknown) {
      const details = err as HttpError;
      setError(details.response?.data?.error ?? "No se pudo crear la solicitud de aprobacion");
    } finally {
      setBusy(false);
    }
  }

  async function uploadDocument() {
    if (!id || !docFile || !docName.trim()) {
      setError("Debes ingresar nombre y seleccionar archivo para el documento");
      return;
    }
    setBusy(true);
    try {
      const fileBase64 = await readFileAsDataUrl(docFile);
      await api.post(`/documents/project/${id}`, {
        name: docName.trim(),
        kind: docKind,
        fileName: docFile.name,
        fileBase64,
      });
      setDocName("");
      setDocKind("DELIVERABLE");
      setDocFile(null);
      await load();
    } catch (err: unknown) {
      const details = err as HttpError;
      setError(details.response?.data?.error ?? "No se pudo subir el documento");
    } finally {
      setBusy(false);
    }
  }

  async function downloadDocument(document: DocumentItem) {
    try {
      const response = await api.get(`/documents/file/${document.id}`, { responseType: "blob" });
      const url = window.URL.createObjectURL(response.data);
      const anchor = documentElement("a");
      anchor.href = url;
      anchor.download = document.name;
      anchor.click();
      window.URL.revokeObjectURL(url);
    } catch {
      setError("No se pudo descargar el documento");
    }
  }

  function startEditDocument(document: DocumentItem) {
    setEditingDocumentId(document.id);
    setEditingDocumentName(document.name);
    setEditingDocumentKind(document.kind);
  }

  function cancelEditDocument() {
    setEditingDocumentId("");
    setEditingDocumentName("");
    setEditingDocumentKind("DELIVERABLE");
  }

  async function saveDocumentChanges(documentId: string) {
    if (!editingDocumentName.trim()) {
      setError("Nombre del documento es requerido");
      return;
    }

    setBusy(true);
    try {
      await api.patch(`/documents/${documentId}`, {
        name: editingDocumentName.trim(),
        kind: editingDocumentKind,
      });
      cancelEditDocument();
      await load();
    } catch (err: unknown) {
      const details = err as HttpError;
      setError(details.response?.data?.error ?? "No se pudo editar el documento");
    } finally {
      setBusy(false);
    }
  }

  async function reviewApproval(approvalId: string, decision: "APPROVE" | "REJECT") {
    setBusy(true);
    try {
      await api.patch(`/approvals/${approvalId}/review`, { decision });
      await load();
    } catch (err: unknown) {
      const details = err as HttpError;
      setError(details.response?.data?.error ?? "No se pudo procesar la aprobacion");
    } finally {
      setBusy(false);
    }
  }

  async function downloadEvidence(approval: ApprovalItem) {
    try {
      const response = await api.get(`/approvals/${approval.id}/evidence/file`, {
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(response.data);
      const anchor = documentElement("a");
      anchor.href = url;
      anchor.download = `${approval.title}-evidence`;
      anchor.click();
      window.URL.revokeObjectURL(url);
    } catch {
      setError("No se pudo descargar la evidencia");
    }
  }

  async function uploadEvidence() {
    if (!selectedApprovalId || !evidenceFile) {
      setError("Selecciona solicitud y archivo de evidencia");
      return;
    }
    setBusy(true);
    try {
      const fileBase64 = await readFileAsDataUrl(evidenceFile);
      await api.post(`/approvals/${selectedApprovalId}/evidence`, {
        fileName: evidenceFile.name,
        fileBase64,
      });
      setEvidenceFile(null);
      await load();
    } catch (err: unknown) {
      const details = err as HttpError;
      setError(details.response?.data?.error ?? "No se pudo subir evidencia");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  return (
    <div style={{ padding: 24, maxWidth: 1100, margin: "0 auto", display: "grid", gap: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
        <div>
          <Link to="/projects" className="home-anchor" style={{ fontWeight: 900, fontSize: 22 }} title="Volver al home">
            ADX
          </Link>
          <div style={{ color: "#6b7280" }}>
            <Link to="/projects">Proyectos</Link> / Detalle
          </div>
        </div>

        <button onClick={() => navigate("/projects")} style={{ padding: 10, fontWeight: 700 }}>
          Volver
        </button>
      </div>

      {loading && <div>Cargando...</div>}
      {error && <div style={{ color: "#b91c1c" }}>{error}</div>}

      {!loading && !error && project && (
        <>
          <div style={{ border: "1px solid #e5e7eb", borderRadius: 12, padding: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 8 }}>
              <div>
                <div style={{ fontWeight: 900, fontSize: 18 }}>{project.name}</div>
                <div style={{ color: "#6b7280", marginTop: 3 }}>
                  {project.client?.name ?? "Sin cliente"} | {project.status}
                  {project.code ? ` | ${project.code}` : ""}
                </div>
              </div>
            </div>

            {project.description && (
              <div style={{ color: "#4b5563", marginTop: 8 }}>{project.description}</div>
            )}

            <div style={{ marginTop: 12, color: "#9ca3af", fontSize: 12 }}>
              Creado: {new Date(project.createdAt).toLocaleString()}
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 12 }}>
            <Card title="Repositorio documental">
              {hasPermission("documents:manage") && (
                <div style={{ display: "grid", gap: 8, marginBottom: 12 }}>
                  <input
                    placeholder="Nombre del documento"
                    value={docName}
                    onChange={(event) => setDocName(event.target.value)}
                    style={{ padding: 8 }}
                  />
                  <select
                    value={docKind}
                    onChange={(event) => setDocKind(event.target.value as DocumentKind)}
                    style={{ padding: 8 }}
                  >
                    <option value="SOW">Declaracion de Trabajo (SOW)</option>
                    <option value="CHANGE_PLAN">Plan de Cambio</option>
                    <option value="MINUTES">Acta / Minuta</option>
                    <option value="DELIVERABLE">Entregable</option>
                    <option value="OTHER">Otro</option>
                  </select>
                  <input type="file" onChange={(event) => setDocFile(event.target.files?.[0] ?? null)} />
                  <button disabled={busy} onClick={() => void uploadDocument()} style={{ padding: 8 }}>
                    Subir documento
                  </button>
                </div>
              )}

              <div style={{ display: "grid", gap: 8 }}>
                {documents.map((document) => (
                  <div key={document.id} style={{ borderBottom: "1px solid #f3f4f6", paddingBottom: 6 }}>
                    {editingDocumentId === document.id ? (
                      <div style={{ display: "grid", gap: 6 }}>
                        <input
                          value={editingDocumentName}
                          onChange={(event) => setEditingDocumentName(event.target.value)}
                          style={{ padding: 8 }}
                        />
                        <select
                          value={editingDocumentKind}
                          onChange={(event) => setEditingDocumentKind(event.target.value as DocumentKind)}
                          style={{ padding: 8 }}
                        >
                          <option value="SOW">Declaracion de Trabajo (SOW)</option>
                          <option value="CHANGE_PLAN">Plan de Cambio</option>
                          <option value="MINUTES">Acta / Minuta</option>
                          <option value="DELIVERABLE">Entregable</option>
                          <option value="OTHER">Otro</option>
                        </select>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button
                            disabled={busy}
                            onClick={() => void saveDocumentChanges(document.id)}
                            style={{ padding: "4px 8px" }}
                          >
                            Guardar
                          </button>
                          <button
                            disabled={busy}
                            onClick={cancelEditDocument}
                            style={{ padding: "4px 8px", background: "linear-gradient(110deg, #7d8ba3, #51627e)" }}
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div style={{ fontWeight: 700 }}>{document.name}</div>
                        <div style={{ color: "#6b7280", fontSize: 12 }}>
                          {translateDocumentKind(document.kind)} | v{document.version}
                        </div>
                        <div style={{ color: "#9ca3af", fontSize: 11, marginBottom: 6 }}>{document.storagePath}</div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                          <button onClick={() => void downloadDocument(document)} style={{ padding: "4px 8px" }}>
                            Descargar
                          </button>
                          <button onClick={() => navigate(`/documents/${document.id}`)} style={{ padding: "4px 8px" }}>
                            Ver detalles
                          </button>
                          {hasPermission("documents:manage") && (
                            <button onClick={() => startEditDocument(document)} style={{ padding: "4px 8px" }}>
                              Editar
                            </button>
                          )}
                          <button
                            disabled
                            title="Pendiente de desarrollo"
                            style={{ padding: "4px 8px", opacity: 0.75, cursor: "not-allowed" }}
                          >
                            Compartir
                          </button>
                          <span
                            style={{
                              fontSize: 10,
                              border: "1px solid rgba(181,106,0,0.44)",
                              color: "#b56a00",
                              background: "rgba(255,180,81,0.18)",
                              borderRadius: 999,
                              padding: "2px 6px",
                            }}
                          >
                            pendiente
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                ))}
                {documents.length === 0 && <div style={{ color: "#6b7280" }}>No hay documentos cargados.</div>}
              </div>
            </Card>

            <Card title="Workflow de aprobaciones">
              <div style={{ display: "grid", gap: 8 }}>
                {hasPermission("approvals:request") && (
                  <div style={{ display: "grid", gap: 6 }}>
                    <input
                      placeholder="Monto (opcional)"
                      value={approvalAmount}
                      onChange={(event) => setApprovalAmount(event.target.value)}
                      style={{ padding: 8 }}
                    />
                    <input
                      placeholder="Horas (opcional)"
                      value={approvalHours}
                      onChange={(event) => setApprovalHours(event.target.value)}
                      style={{ padding: 8 }}
                    />
                    <button disabled={busy} onClick={() => void createApproval("HOURS")} style={{ padding: 8 }}>
                      Solicitar aprobacion de horas
                    </button>
                    <button disabled={busy} onClick={() => void createApproval("EXPENSE")} style={{ padding: 8 }}>
                      Solicitar aprobacion de gasto
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => void createApproval("SCOPE_CHANGE")}
                      style={{ padding: 8 }}
                    >
                      Solicitar cambio de alcance
                    </button>
                    <button disabled={busy} onClick={() => void createApproval("INVOICE")} style={{ padding: 8 }}>
                      Solicitar aprobacion de factura
                    </button>
                  </div>
                )}

                <div style={{ borderTop: "1px solid #f3f4f6", paddingTop: 8, display: "grid", gap: 6 }}>
                  {approvals.map((approval) => (
                    <div key={approval.id} style={{ borderBottom: "1px solid #f3f4f6", paddingBottom: 8 }}>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>{approval.title}</div>
                      <div style={{ color: "#6b7280", fontSize: 12 }}>
                        {approval.type} | {approval.status}
                        {approval.dueAt ? ` | ${new Date(approval.dueAt).toLocaleDateString()}` : ""}
                      </div>

                      {approval.payload?.workflow?.stages?.length ? (
                        <div style={{ marginTop: 5, fontSize: 11, color: "#4b5563" }}>
                          {approval.payload.workflow.stages.map((stage) => (
                            <div key={`${approval.id}-${stage.order}`}>
                              Etapa {stage.order}: {stage.role} ({stage.status})
                              {stage.note ? ` | nota: ${stage.note}` : ""}
                            </div>
                          ))}
                        </div>
                      ) : null}

                      {approval.evidenceUrl && (
                        <div style={{ marginTop: 4, color: "#6b7280", fontSize: 11, display: "grid", gap: 4 }}>
                          <div>Evidencia: {approval.evidenceUrl}</div>
                          <button
                            onClick={() => void downloadEvidence(approval)}
                            style={{ width: "fit-content", padding: "4px 8px" }}
                          >
                            Descargar evidencia
                          </button>
                        </div>
                      )}

                      {hasPermission("approvals:review") && approval.status === "PENDING" && (
                        <div style={{ marginTop: 6, display: "flex", gap: 6 }}>
                          <button
                            disabled={busy}
                            onClick={() => void reviewApproval(approval.id, "APPROVE")}
                            style={{ padding: "4px 8px" }}
                          >
                            Aprobar etapa
                          </button>
                          <button
                            disabled={busy}
                            onClick={() => void reviewApproval(approval.id, "REJECT")}
                            style={{ padding: "4px 8px" }}
                          >
                            Rechazar etapa
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                  {approvals.length === 0 && (
                    <div style={{ color: "#6b7280" }}>Sin solicitudes para este proyecto.</div>
                  )}
                </div>

                {(hasPermission("approvals:request") || hasPermission("approvals:review")) && (
                  <div style={{ borderTop: "1px solid #f3f4f6", paddingTop: 8, display: "grid", gap: 6 }}>
                    <div style={{ fontWeight: 700, fontSize: 12 }}>Adjuntar evidencia</div>
                    <select
                      value={selectedApprovalId}
                      onChange={(event) => setSelectedApprovalId(event.target.value)}
                      style={{ padding: 8 }}
                    >
                      <option value="">Selecciona solicitud</option>
                      {pendingApprovals.map((approval) => (
                        <option value={approval.id} key={approval.id}>
                          {approval.title}
                        </option>
                      ))}
                    </select>
                    <input
                      type="file"
                      onChange={(event) => setEvidenceFile(event.target.files?.[0] ?? null)}
                    />
                    <button disabled={busy} onClick={() => void uploadEvidence()} style={{ padding: 8 }}>
                      Subir evidencia
                    </button>
                  </div>
                )}
              </div>
            </Card>
          </div>

          {hasPermission("audit:view") && (
            <Card title="Auditoria y trazabilidad">
              <div style={{ display: "grid", gap: 6 }}>
                {auditLogs.map((item) => (
                  <div key={item.id} style={{ borderBottom: "1px solid #f3f4f6", paddingBottom: 5 }}>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>
                      {item.action} ({item.entityType})
                    </div>
                    <div style={{ color: "#6b7280", fontSize: 12 }}>
                      {item.actor?.user?.name ?? "Sistema"} | {new Date(item.createdAt).toLocaleString()}
                    </div>
                  </div>
                ))}
                {auditLogs.length === 0 && <div style={{ color: "#6b7280" }}>No hay eventos auditables.</div>}
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{ border: "1px solid #e5e7eb", borderRadius: 12, padding: 14 }}>
      <div style={{ fontWeight: 900, marginBottom: 10 }}>{title}</div>
      {children}
    </div>
  );
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("No se pudo leer el archivo"));
    reader.readAsDataURL(file);
  });
}

function documentElement<K extends keyof HTMLElementTagNameMap>(tag: K): HTMLElementTagNameMap[K] {
  return document.createElement(tag);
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
