import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { useWorkspaceSettings } from "../settings/WorkspaceSettingsContext";

type DocumentKind = "SOW" | "CHANGE_PLAN" | "MINUTES" | "DELIVERABLE" | "OTHER";

type ProjectOption = {
  id: string;
  name: string;
  code?: string | null;
};

type TemplateItem = {
  id: string;
  name: string;
  kind: DocumentKind;
  body?: unknown;
  createdAt: string;
};

type DocumentItem = {
  id: string;
  name: string;
  kind: DocumentKind;
  version: number;
  storagePath: string;
  createdAt: string;
  template?: {
    id: string;
    name: string;
    kind: DocumentKind;
  } | null;
};

type HttpError = {
  response?: {
    status?: number;
    data?: { error?: string };
  };
};

export default function DocumentsTemplatesPage() {
  const navigate = useNavigate();
  const { logout, hasPermission } = useAuth();
  const { settings } = useWorkspaceSettings();

  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);

  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [kindFilter, setKindFilter] = useState<DocumentKind | "">("");

  const [templateName, setTemplateName] = useState("");
  const [templateKind, setTemplateKind] = useState<DocumentKind>("DELIVERABLE");
  const [templateBody, setTemplateBody] = useState("");

  const [docName, setDocName] = useState("");
  const [docKind, setDocKind] = useState<DocumentKind>("DELIVERABLE");
  const [docTemplateId, setDocTemplateId] = useState("");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [editingDocumentId, setEditingDocumentId] = useState("");
  const [editingDocumentName, setEditingDocumentName] = useState("");
  const [editingDocumentKind, setEditingDocumentKind] = useState<DocumentKind>("DELIVERABLE");

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const selectedProject = useMemo(
    () => projects.find((project) => project.id === selectedProjectId) ?? null,
    [projects, selectedProjectId]
  );

  const availableTemplatesForDocument = useMemo(
    () => templates.filter((template) => template.kind === docKind),
    [templates, docKind]
  );

  const filteredTemplates = useMemo(
    () => (kindFilter ? templates.filter((template) => template.kind === kindFilter) : templates),
    [templates, kindFilter]
  );

  const filteredDocuments = useMemo(
    () => (kindFilter ? documents.filter((document) => document.kind === kindFilter) : documents),
    [documents, kindFilter]
  );

  async function loadBase() {
    setLoading(true);
    setError("");

    try {
      const [projectsRes, templatesRes] = await Promise.all([
        api.get<ProjectOption[]>("/projects"),
        api.get<TemplateItem[]>("/documents/templates"),
      ]);

      const nextProjects = projectsRes.data ?? [];
      setProjects(nextProjects);
      setTemplates(templatesRes.data ?? []);

      if (!selectedProjectId && nextProjects.length > 0) {
        setSelectedProjectId(nextProjects[0].id);
      } else if (selectedProjectId && !nextProjects.some((project) => project.id === selectedProjectId)) {
        setSelectedProjectId(nextProjects[0]?.id ?? "");
      }
    } catch (err: unknown) {
      const details = err as HttpError;
      if (details.response?.status === 401) {
        logout();
        navigate("/login");
        return;
      }
      setError(details.response?.data?.error ?? "No se pudo cargar documentos y plantillas");
    } finally {
      setLoading(false);
    }
  }

  async function loadDocuments(projectId: string) {
    if (!projectId) {
      setDocuments([]);
      return;
    }

    try {
      const documentsRes = await api.get<DocumentItem[]>(`/documents/project/${projectId}`);
      setDocuments(documentsRes.data ?? []);
    } catch (err: unknown) {
      const details = err as HttpError;
      if (details.response?.status === 401) {
        logout();
        navigate("/login");
        return;
      }
      setError(details.response?.data?.error ?? "No se pudieron cargar documentos del proyecto");
    }
  }

  async function createTemplate() {
    if (!templateName.trim()) {
      setError("Debes ingresar nombre para la plantilla");
      return;
    }

    let parsedBody: unknown = undefined;
    if (settings.documents.enableTemplateJsonEditor && templateBody.trim()) {
      try {
        parsedBody = JSON.parse(templateBody);
      } catch {
        setError("El body de la plantilla debe ser JSON valido");
        return;
      }
    }

    setBusy(true);
    setError("");

    try {
      await api.post("/documents/templates", {
        name: templateName.trim(),
        kind: templateKind,
        body: parsedBody,
      });

      setTemplateName("");
      setTemplateKind("DELIVERABLE");
      setTemplateBody("");
      await loadBase();
    } catch (err: unknown) {
      const details = err as HttpError;
      setError(details.response?.data?.error ?? "No se pudo crear la plantilla");
    } finally {
      setBusy(false);
    }
  }

  async function uploadDocument() {
    if (!selectedProjectId || !docName.trim() || !docFile) {
      setError("Proyecto, nombre y archivo son requeridos para subir documento");
      return;
    }

    const maxBytes = settings.documents.maxUploadMb * 1024 * 1024;
    if (docFile.size > maxBytes) {
      setError(`El archivo supera el maximo configurado de ${settings.documents.maxUploadMb} MB`);
      return;
    }

    setBusy(true);
    setError("");

    try {
      const fileBase64 = await readFileAsDataUrl(docFile);
      await api.post(`/documents/project/${selectedProjectId}`, {
        name: docName.trim(),
        kind: docKind,
        templateId: docTemplateId || undefined,
        fileName: docFile.name,
        fileBase64,
      });

      setDocName("");
      setDocKind("DELIVERABLE");
      setDocTemplateId("");
      setDocFile(null);
      await loadDocuments(selectedProjectId);
    } catch (err: unknown) {
      const details = err as HttpError;
      setError(details.response?.data?.error ?? "No se pudo subir el documento");
    } finally {
      setBusy(false);
    }
  }

  async function downloadDocument(documentItem: DocumentItem) {
    try {
      const response = await api.get(`/documents/file/${documentItem.id}`, { responseType: "blob" });
      const url = window.URL.createObjectURL(response.data);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = documentItem.name;
      anchor.click();
      window.URL.revokeObjectURL(url);
    } catch {
      setError("No se pudo descargar el documento");
    }
  }

  function startEditDocument(documentItem: DocumentItem) {
    setEditingDocumentId(documentItem.id);
    setEditingDocumentName(documentItem.name);
    setEditingDocumentKind(documentItem.kind);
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
    setError("");
    try {
      await api.patch(`/documents/${documentId}`, {
        name: editingDocumentName.trim(),
        kind: editingDocumentKind,
      });
      cancelEditDocument();
      await loadDocuments(selectedProjectId);
    } catch (err: unknown) {
      const details = err as HttpError;
      setError(details.response?.data?.error ?? "No se pudo editar el documento");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void loadBase();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadDocuments(selectedProjectId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProjectId]);

  useEffect(() => {
    if (!docTemplateId) return;
    const isCompatible = templates.some((template) => template.id === docTemplateId && template.kind === docKind);
    if (!isCompatible) {
      setDocTemplateId("");
    }
  }, [docKind, docTemplateId, templates]);

  useEffect(() => {
    if (kindFilter) return;
    if (settings.documents.defaultKindFilter !== "ALL") {
      setKindFilter(settings.documents.defaultKindFilter);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.documents.defaultKindFilter]);

  return (
    <div style={{ padding: 24, display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div>
          <div style={{ fontWeight: 900, fontSize: 26 }}>Documentos y Plantillas</div>
          <div style={{ color: "#51627e", fontSize: 13 }}>
            Repositorio documental por proyecto con versionado y plantillas reutilizables
          </div>
        </div>
        <button onClick={() => void loadBase()} disabled={busy} style={{ padding: "8px 12px" }}>
          Refrescar
        </button>
      </div>

      <div style={{ border: "1px solid #d7e2f3", borderRadius: 14, padding: 12, background: "rgba(255,255,255,0.82)" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8 }}>
          <select value={selectedProjectId} onChange={(event) => setSelectedProjectId(event.target.value)}>
            <option value="">Selecciona proyecto</option>
            {projects.map((project) => (
              <option value={project.id} key={project.id}>
                {project.name}
              </option>
            ))}
          </select>

          <select value={kindFilter} onChange={(event) => setKindFilter((event.target.value || "") as DocumentKind | "")}>
            <option value="">Todos los tipos</option>
            <option value="SOW">Declaracion de Trabajo</option>
            <option value="CHANGE_PLAN">Plan de Cambio</option>
            <option value="MINUTES">Acta / Minuta</option>
            <option value="DELIVERABLE">Entregable</option>
            <option value="OTHER">Otro</option>
          </select>

          <div style={{ display: "flex", alignItems: "center", color: "#51627e", fontSize: 12, padding: "0 6px" }}>
            Plantillas: {filteredTemplates.length} | Documentos: {filteredDocuments.length}
          </div>

          {selectedProject && (
            <div style={{ display: "flex", alignItems: "center", color: "#51627e", fontSize: 12, padding: "0 6px" }}>
              Proyecto: <Link to={`/projects/${selectedProject.id}`} style={{ marginLeft: 4 }}>{selectedProject.name}</Link>
            </div>
          )}
        </div>
      </div>

      {loading && <div>Cargando...</div>}
      {error && <div style={{ color: "#b91c1c" }}>{error}</div>}

      {!loading && !error && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 12 }}>
          <section
            style={{
              border: "1px solid #d7e2f3",
              borderRadius: 14,
              padding: 12,
              background: "rgba(255,255,255,0.86)",
              display: "grid",
              gap: 10,
            }}
          >
            <div style={{ fontWeight: 800 }}>Plantillas</div>

            {hasPermission("templates:manage") && (
              <div style={{ display: "grid", gap: 8, borderBottom: "1px solid #edf2fb", paddingBottom: 10 }}>
                <input
                  placeholder="Nombre de plantilla"
                  value={templateName}
                  onChange={(event) => setTemplateName(event.target.value)}
                />
                <select value={templateKind} onChange={(event) => setTemplateKind(event.target.value as DocumentKind)}>
                  <option value="SOW">Declaracion de Trabajo</option>
                  <option value="CHANGE_PLAN">Plan de Cambio</option>
                  <option value="MINUTES">Acta / Minuta</option>
                  <option value="DELIVERABLE">Entregable</option>
                  <option value="OTHER">Otro</option>
                </select>
                {settings.documents.enableTemplateJsonEditor && (
                  <textarea
                    rows={5}
                    placeholder='Body JSON (opcional), ej: {"secciones":["objetivo","alcance"]}'
                    value={templateBody}
                    onChange={(event) => setTemplateBody(event.target.value)}
                  />
                )}
                <button onClick={() => void createTemplate()} disabled={busy} style={{ padding: "8px 12px" }}>
                  Crear plantilla
                </button>
              </div>
            )}

            <div style={{ display: "grid", gap: 8 }}>
              {filteredTemplates.map((template) => (
                <article
                  key={template.id}
                  style={{ border: "1px solid #edf2fb", borderRadius: 10, padding: 10, background: "rgba(255,255,255,0.72)" }}
                >
                  <div style={{ fontWeight: 700 }}>{template.name}</div>
                  <div style={{ color: "#51627e", fontSize: 12 }}>{translateDocumentKind(template.kind)}</div>
                  <div style={{ color: "#7d8ba3", fontSize: 11, marginTop: 4 }}>
                    Creada: {new Date(template.createdAt).toLocaleString()}
                  </div>
                </article>
              ))}
              {filteredTemplates.length === 0 && (
                <div style={{ color: "#51627e", border: "1px dashed #bbcced", borderRadius: 10, padding: 10 }}>
                  No hay plantillas para el filtro seleccionado.
                </div>
              )}
            </div>
          </section>

          <section
            style={{
              border: "1px solid #d7e2f3",
              borderRadius: 14,
              padding: 12,
              background: "rgba(255,255,255,0.86)",
              display: "grid",
              gap: 10,
            }}
          >
            <div style={{ fontWeight: 800 }}>Repositorio documental</div>

            {hasPermission("documents:manage") && (
              <div style={{ display: "grid", gap: 8, borderBottom: "1px solid #edf2fb", paddingBottom: 10 }}>
                <input
                  placeholder="Nombre de documento"
                  value={docName}
                  onChange={(event) => setDocName(event.target.value)}
                />
                <select value={docKind} onChange={(event) => setDocKind(event.target.value as DocumentKind)}>
                  <option value="SOW">Declaracion de Trabajo</option>
                  <option value="CHANGE_PLAN">Plan de Cambio</option>
                  <option value="MINUTES">Acta / Minuta</option>
                  <option value="DELIVERABLE">Entregable</option>
                  <option value="OTHER">Otro</option>
                </select>
                <select value={docTemplateId} onChange={(event) => setDocTemplateId(event.target.value)}>
                  <option value="">Sin plantilla</option>
                  {availableTemplatesForDocument.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.name}
                    </option>
                  ))}
                </select>
                <input type="file" onChange={(event) => setDocFile(event.target.files?.[0] ?? null)} />
                <div style={{ color: "#51627e", fontSize: 11 }}>
                  Maximo configurado: {settings.documents.maxUploadMb} MB
                </div>
                <button onClick={() => void uploadDocument()} disabled={busy} style={{ padding: "8px 12px" }}>
                  Subir documento
                </button>
              </div>
            )}

            <div style={{ display: "grid", gap: 8 }}>
              {filteredDocuments.map((documentItem) => (
                <article
                  key={documentItem.id}
                  style={{ border: "1px solid #edf2fb", borderRadius: 10, padding: 10, background: "rgba(255,255,255,0.72)" }}
                >
                  {editingDocumentId === documentItem.id ? (
                    <div style={{ display: "grid", gap: 8 }}>
                      <input
                        value={editingDocumentName}
                        onChange={(event) => setEditingDocumentName(event.target.value)}
                      />
                      <select
                        value={editingDocumentKind}
                        onChange={(event) => setEditingDocumentKind(event.target.value as DocumentKind)}
                      >
                        <option value="SOW">Declaracion de Trabajo</option>
                        <option value="CHANGE_PLAN">Plan de Cambio</option>
                        <option value="MINUTES">Acta / Minuta</option>
                        <option value="DELIVERABLE">Entregable</option>
                        <option value="OTHER">Otro</option>
                      </select>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <button onClick={() => void saveDocumentChanges(documentItem.id)} disabled={busy} style={{ padding: "6px 10px" }}>
                          Guardar
                        </button>
                        <button
                          onClick={cancelEditDocument}
                          disabled={busy}
                          style={{ padding: "6px 10px", background: "linear-gradient(110deg, #7d8ba3, #51627e)" }}
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                        <div style={{ fontWeight: 700 }}>{documentItem.name}</div>
                        <div style={{ color: "#7d8ba3", fontSize: 12 }}>v{documentItem.version}</div>
                      </div>
                      <div style={{ color: "#51627e", fontSize: 12 }}>
                        {translateDocumentKind(documentItem.kind)}
                        {documentItem.template?.name ? ` | Plantilla: ${documentItem.template.name}` : ""}
                      </div>
                      <div style={{ color: "#7d8ba3", fontSize: 11, marginTop: 4 }}>
                        Cargado: {new Date(documentItem.createdAt).toLocaleString()}
                      </div>
                      {settings.documents.showStoragePath && (
                        <div style={{ color: "#9ca3af", fontSize: 11, marginTop: 2 }}>{documentItem.storagePath}</div>
                      )}
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginTop: 8 }}>
                        <button onClick={() => void downloadDocument(documentItem)} style={{ padding: "6px 10px" }}>
                          Descargar
                        </button>
                        <button onClick={() => navigate(`/documents/${documentItem.id}`)} style={{ padding: "6px 10px" }}>
                          Ver detalles
                        </button>
                        {hasPermission("documents:manage") && (
                          <button onClick={() => startEditDocument(documentItem)} style={{ padding: "6px 10px" }}>
                            Editar
                          </button>
                        )}
                        <button
                          disabled
                          title="Pendiente de desarrollo"
                          style={{ padding: "6px 10px", opacity: 0.75, cursor: "not-allowed" }}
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
                </article>
              ))}
              {filteredDocuments.length === 0 && (
                <div style={{ color: "#51627e", border: "1px dashed #bbcced", borderRadius: 10, padding: 10 }}>
                  No hay documentos para el proyecto o filtro seleccionado.
                </div>
              )}
            </div>
          </section>
        </div>
      )}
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
