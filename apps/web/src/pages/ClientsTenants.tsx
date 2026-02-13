import { useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { useWorkspaceSettings } from "../settings/WorkspaceSettingsContext";

type Role = "ADMIN" | "PM" | "CONSULTOR" | "FINANZAS" | "CLIENTE" | "SPONSOR" | "CHANGE_MANAGER";

type WorkspaceCurrent = {
  tenant: { id: string; name: string; slug: string };
  membership: { id: string; role: Role };
  user: { id: string; name: string; email: string };
};

type ClientItem = {
  id: string;
  name: string;
  code?: string | null;
  email?: string | null;
  phone?: string | null;
  accessRole: Role;
  createdAt: string;
  updatedAt: string;
  _count?: { projects: number };
};

type MemberItem = {
  id: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
  user: { id: string; name: string; email: string };
};

type HttpError = {
  response?: {
    status?: number;
    data?: { error?: string };
  };
};

export default function ClientsTenantsPage() {
  const { user, logout, switchTenant, hasPermission } = useAuth();
  const { settings } = useWorkspaceSettings();

  const [workspace, setWorkspace] = useState<WorkspaceCurrent | null>(null);
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [members, setMembers] = useState<MemberItem[]>([]);
  const [membersError, setMembersError] = useState("");

  const [newClient, setNewClient] = useState({
    name: "",
    code: "",
    email: "",
    phone: "",
    accessRole: "CLIENTE" as Role,
  });
  const [editingClientId, setEditingClientId] = useState("");
  const [editClient, setEditClient] = useState({
    name: "",
    code: "",
    email: "",
    phone: "",
    accessRole: "CLIENTE" as Role,
  });

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const activeTenantId = user?.tenant.id ?? workspace?.tenant.id ?? "";
  const memberships = user?.memberships ?? [];
  const isAdmin = (workspace?.membership.role ?? (user?.role as Role | undefined)) === "ADMIN";
  const canEditClients = isAdmin || settings.clients.allowClientEditForNonAdmin;

  const tenantAccess = useMemo(
    () =>
      memberships
        .map((membership) => ({
          id: membership.id,
          role: membership.role as Role,
          tenant: membership.tenant,
          active: membership.tenant.id === activeTenantId,
        }))
        .sort((a, b) => a.tenant.name.localeCompare(b.tenant.name)),
    [memberships, activeTenantId]
  );

  async function loadBase() {
    setLoading(true);
    setError("");
    setMembersError("");

    try {
      const [workspaceRes, clientsRes] = await Promise.all([
        api.get<WorkspaceCurrent>("/workspace/current"),
        api.get<ClientItem[]>("/workspace/clients"),
      ]);

      setWorkspace(workspaceRes.data);
      setClients(clientsRes.data ?? []);

      if (hasPermission("memberships:manage")) {
        try {
          const membersRes = await api.get<MemberItem[]>("/workspace/members");
          setMembers(membersRes.data ?? []);
        } catch (err: unknown) {
          const details = err as HttpError;
          if (details.response?.status === 401) {
            logout();
            return;
          }
          setMembers([]);
          setMembersError(details.response?.data?.error ?? "No se pudo cargar miembros del tenant");
        }
      } else {
        setMembers([]);
      }
    } catch (err: unknown) {
      const details = err as HttpError;
      if (details.response?.status === 401) {
        logout();
        return;
      }
      setError(details.response?.data?.error ?? "No se pudo cargar clientes y tenants");
    } finally {
      setLoading(false);
    }
  }

  async function reloadClients() {
    const clientsRes = await api.get<ClientItem[]>("/workspace/clients");
    setClients(clientsRes.data ?? []);
  }

  async function onSwitchTenant(tenantId: string) {
    if (!tenantId || tenantId === activeTenantId) {
      return;
    }

    setBusy(true);
    setError("");
    try {
      await switchTenant(tenantId);
      window.location.reload();
    } catch (err: unknown) {
      const details = err as HttpError;
      setError(details.response?.data?.error ?? "No se pudo cambiar de tenant");
      setBusy(false);
    }
  }

  async function createClient() {
    if (!hasPermission("projects:create")) {
      setError("No tienes permisos para crear clientes");
      return;
    }

    if (!newClient.name.trim()) {
      setError("Nombre del cliente es requerido");
      return;
    }

    setBusy(true);
    setError("");
    try {
      await api.post("/workspace/clients", {
        name: newClient.name.trim(),
        code: newClient.code.trim() || undefined,
        email: newClient.email.trim() || undefined,
        phone: newClient.phone.trim() || undefined,
        accessRole: newClient.accessRole,
      });
      setNewClient({ name: "", code: "", email: "", phone: "", accessRole: "CLIENTE" });
      await reloadClients();
    } catch (err: unknown) {
      const details = err as HttpError;
      setError(details.response?.data?.error ?? "No se pudo crear cliente");
    } finally {
      setBusy(false);
    }
  }

  function startEditClient(client: ClientItem) {
    if (!canEditClients) return;
    setEditingClientId(client.id);
    setEditClient({
      name: client.name,
      code: client.code ?? "",
      email: client.email ?? "",
      phone: client.phone ?? "",
      accessRole: client.accessRole,
    });
  }

  function cancelEditClient() {
    setEditingClientId("");
    setEditClient({ name: "", code: "", email: "", phone: "", accessRole: "CLIENTE" });
  }

  async function saveClientChanges(clientId: string) {
    if (!canEditClients) {
      setError("No tienes permisos para editar clientes");
      return;
    }
    if (!editClient.name.trim()) {
      setError("Nombre del cliente es requerido");
      return;
    }

    setBusy(true);
    setError("");
    try {
      await api.patch(`/workspace/clients/${clientId}`, {
        name: editClient.name.trim(),
        code: editClient.code.trim() || undefined,
        email: editClient.email.trim() || undefined,
        phone: editClient.phone.trim() || undefined,
        accessRole: editClient.accessRole,
      });
      cancelEditClient();
      await reloadClients();
    } catch (err: unknown) {
      const details = err as HttpError;
      setError(details.response?.data?.error ?? "No se pudo editar cliente");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void loadBase();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div style={{ padding: 24, display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <div>
          <div style={{ fontWeight: 900, fontSize: 26 }}>Clientes y Tenants</div>
          <div style={{ color: "#51627e", fontSize: 13 }}>
            Gestion del contexto organizacional, clientes y acceso multi-tenant
          </div>
        </div>

        <button onClick={() => void loadBase()} disabled={busy} style={{ padding: "8px 12px" }}>
          Refrescar
        </button>
      </div>

      {loading && <div>Cargando...</div>}
      {error && <div style={{ color: "#b91c1c" }}>{error}</div>}

      {!loading && !error && (
        <>
          <div className="kpi-grid">
            <MetricCard label="Tenants disponibles" value={tenantAccess.length || 1} />
            <MetricCard label="Clientes en tenant activo" value={clients.length} />
            <MetricCard label="Miembros del tenant" value={members.length} />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <section style={{ border: "1px solid #d7e2f3", borderRadius: 14, padding: 12, background: "rgba(255,255,255,0.82)" }}>
              <div style={{ fontWeight: 800, marginBottom: 8 }}>Tenant activo</div>
              <div style={{ display: "grid", gap: 6 }}>
                <div>
                  <strong>Nombre:</strong> {workspace?.tenant.name ?? user?.tenant.name ?? "-"}
                </div>
                <div>
                  <strong>Slug:</strong> {workspace?.tenant.slug ?? user?.tenant.slug ?? "-"}
                </div>
                <div>
                  <strong>Rol:</strong> {translateRole(workspace?.membership.role ?? (user?.role as Role | undefined))}
                </div>
              </div>

              {tenantAccess.length > 1 && (
                <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>Cambiar tenant</div>
                  <select value={activeTenantId} onChange={(event) => void onSwitchTenant(event.target.value)}>
                    {tenantAccess.map((item) => (
                      <option key={item.id} value={item.tenant.id}>
                        {item.tenant.name} ({translateRole(item.role)})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </section>

            <section style={{ border: "1px solid #d7e2f3", borderRadius: 14, padding: 12, background: "rgba(255,255,255,0.82)" }}>
              <div style={{ fontWeight: 800, marginBottom: 8 }}>Acceso multi-tenant</div>
              <div style={{ display: "grid", gap: 8 }}>
                {tenantAccess.map((item) => (
                  <article
                    key={item.id}
                    style={{
                      border: "1px solid #edf2fb",
                      borderRadius: 10,
                      padding: 10,
                      background: item.active ? "rgba(0,168,232,0.08)" : "rgba(255,255,255,0.72)",
                    }}
                  >
                    <div style={{ fontWeight: 700 }}>
                      {item.tenant.name} {item.active ? "(Activo)" : ""}
                    </div>
                    <div style={{ color: "#51627e", fontSize: 12 }}>
                      {item.tenant.slug} | {translateRole(item.role)}
                    </div>
                  </article>
                ))}
                {tenantAccess.length === 0 && (
                  <div style={{ color: "#51627e" }}>
                    Solo tienes acceso al tenant activo actual.
                  </div>
                )}
              </div>
            </section>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <section style={{ border: "1px solid #d7e2f3", borderRadius: 14, padding: 12, background: "rgba(255,255,255,0.86)" }}>
              <div style={{ fontWeight: 800, marginBottom: 8 }}>Clientes del tenant</div>

              {hasPermission("projects:create") && (
                <div style={{ display: "grid", gap: 8, borderBottom: "1px solid #edf2fb", paddingBottom: 10, marginBottom: 10 }}>
                  <input
                    placeholder="Nombre del cliente"
                    value={newClient.name}
                    onChange={(event) => setNewClient((prev) => ({ ...prev, name: event.target.value }))}
                  />
                  <input
                    placeholder="Codigo (opcional)"
                    value={newClient.code}
                    onChange={(event) => setNewClient((prev) => ({ ...prev, code: event.target.value }))}
                  />
                  <input
                    placeholder="Correo de contacto (opcional)"
                    value={newClient.email}
                    onChange={(event) => setNewClient((prev) => ({ ...prev, email: event.target.value }))}
                  />
                  <input
                    placeholder="Telefono de contacto (opcional)"
                    value={newClient.phone}
                    onChange={(event) => setNewClient((prev) => ({ ...prev, phone: event.target.value }))}
                  />
                  <select
                    value={newClient.accessRole}
                    onChange={(event) => setNewClient((prev) => ({ ...prev, accessRole: event.target.value as Role }))}
                  >
                    {ROLE_OPTIONS.map((role) => (
                      <option value={role} key={role}>
                        Rol de acceso: {translateRole(role)}
                      </option>
                    ))}
                  </select>
                  <div style={{ color: "#51627e", fontSize: 12 }}>
                    Vistas habilitadas: {getViewsForRole(newClient.accessRole).join(", ")}
                  </div>
                  <button onClick={() => void createClient()} disabled={busy} style={{ padding: "8px 12px" }}>
                    Crear cliente
                  </button>
                </div>
              )}

              <div style={{ display: "grid", gap: 8 }}>
                {clients.map((client) => (
                  <article
                    key={client.id}
                    style={{ border: "1px solid #edf2fb", borderRadius: 10, padding: 10, background: "rgba(255,255,255,0.72)" }}
                  >
                    {editingClientId === client.id ? (
                      <div style={{ display: "grid", gap: 8 }}>
                        <input
                          placeholder="Nombre del cliente"
                          value={editClient.name}
                          onChange={(event) => setEditClient((prev) => ({ ...prev, name: event.target.value }))}
                        />
                        <input
                          placeholder="Codigo (opcional)"
                          value={editClient.code}
                          onChange={(event) => setEditClient((prev) => ({ ...prev, code: event.target.value }))}
                        />
                        <input
                          placeholder="Correo de contacto (opcional)"
                          value={editClient.email}
                          onChange={(event) => setEditClient((prev) => ({ ...prev, email: event.target.value }))}
                        />
                        <input
                          placeholder="Telefono de contacto (opcional)"
                          value={editClient.phone}
                          onChange={(event) => setEditClient((prev) => ({ ...prev, phone: event.target.value }))}
                        />
                        <select
                          value={editClient.accessRole}
                          onChange={(event) => setEditClient((prev) => ({ ...prev, accessRole: event.target.value as Role }))}
                        >
                          {ROLE_OPTIONS.map((role) => (
                            <option value={role} key={role}>
                              Rol de acceso: {translateRole(role)}
                            </option>
                          ))}
                        </select>
                        <div style={{ color: "#51627e", fontSize: 12 }}>
                          Vistas habilitadas: {getViewsForRole(editClient.accessRole).join(", ")}
                        </div>
                        <div style={{ display: "flex", gap: 8 }}>
                          <button
                            onClick={() => void saveClientChanges(client.id)}
                            disabled={busy}
                            style={{ padding: "6px 10px" }}
                          >
                            Guardar cambios
                          </button>
                          <button
                            onClick={cancelEditClient}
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
                          <div style={{ fontWeight: 700 }}>{client.name}</div>
                          {canEditClients && (
                            <button onClick={() => startEditClient(client)} style={{ padding: "6px 10px" }}>
                              Editar
                            </button>
                          )}
                        </div>
                        <div style={{ color: "#51627e", fontSize: 12 }}>
                          {client.code ? `Codigo: ${client.code}` : "Sin codigo"}
                        </div>
                        <div style={{ color: "#51627e", fontSize: 12 }}>
                          Correo: {client.email || "Sin correo"}
                        </div>
                        <div style={{ color: "#51627e", fontSize: 12 }}>
                          Telefono: {client.phone || "Sin telefono"}
                        </div>
                        <div style={{ color: "#51627e", fontSize: 12 }}>
                          Rol de acceso: {translateRole(client.accessRole)}
                        </div>
                        <div style={{ color: "#51627e", fontSize: 12 }}>
                          Vistas habilitadas: {getViewsForRole(client.accessRole).join(", ")}
                        </div>
                        <div style={{ color: "#51627e", fontSize: 12 }}>
                          Proyectos vinculados: {client._count?.projects ?? 0}
                        </div>
                        <div style={{ color: "#7d8ba3", fontSize: 11, marginTop: 3 }}>
                          Creado: {new Date(client.createdAt).toLocaleString()} | Actualizado:{" "}
                          {new Date(client.updatedAt).toLocaleString()}
                        </div>
                      </>
                    )}
                  </article>
                ))}
                {clients.length === 0 && (
                  <div style={{ color: "#51627e", border: "1px dashed #bbcced", borderRadius: 10, padding: 10 }}>
                    No hay clientes registrados en este tenant.
                  </div>
                )}
              </div>
            </section>

            <section style={{ border: "1px solid #d7e2f3", borderRadius: 14, padding: 12, background: "rgba(255,255,255,0.86)" }}>
              <div style={{ fontWeight: 800, marginBottom: 8 }}>Miembros del tenant</div>

              {hasPermission("memberships:manage") ? (
                <div style={{ display: "grid", gap: 8 }}>
                  {membersError && <div style={{ color: "#b91c1c" }}>{membersError}</div>}
                  {members.map((member) => (
                    <article
                      key={member.id}
                      style={{ border: "1px solid #edf2fb", borderRadius: 10, padding: 10, background: "rgba(255,255,255,0.72)" }}
                    >
                      <div style={{ fontWeight: 700 }}>{member.user.name}</div>
                      <div style={{ color: "#51627e", fontSize: 12 }}>
                        {member.user.email} | {translateRole(member.role)}
                      </div>
                      <div style={{ color: "#7d8ba3", fontSize: 11, marginTop: 3 }}>
                        Estado: {member.isActive ? "Activo" : "Inactivo"} | Alta: {new Date(member.createdAt).toLocaleDateString()}
                      </div>
                    </article>
                  ))}
                  {members.length === 0 && (
                    <div style={{ color: "#51627e", border: "1px dashed #bbcced", borderRadius: 10, padding: 10 }}>
                      No hay miembros para mostrar.
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ color: "#51627e", border: "1px dashed #bbcced", borderRadius: 10, padding: 10 }}>
                  No tienes permisos para listar miembros del tenant.
                </div>
              )}
            </section>
          </div>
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

function translateRole(role: Role | undefined): string {
  switch (role) {
    case "ADMIN":
      return "Admin";
    case "PM":
      return "PM";
    case "CONSULTOR":
      return "Consultor";
    case "FINANZAS":
      return "Finanzas";
    case "CLIENTE":
      return "Cliente";
    case "SPONSOR":
      return "Sponsor";
    case "CHANGE_MANAGER":
      return "Change Manager";
    default:
      return role ?? "-";
  }
}

const ROLE_OPTIONS: Role[] = ["ADMIN", "PM", "CONSULTOR", "FINANZAS", "CLIENTE", "SPONSOR", "CHANGE_MANAGER"];

const ROLE_PERMISSIONS: Record<Role, string[]> = {
  ADMIN: [
    "projects:view",
    "projects:create",
    "projects:update",
    "documents:view",
    "documents:manage",
    "templates:manage",
    "approvals:request",
    "approvals:review",
    "notifications:view",
    "reports:view",
    "reports:export",
    "audit:view",
    "memberships:manage",
  ],
  PM: [
    "projects:view",
    "projects:create",
    "projects:update",
    "documents:view",
    "documents:manage",
    "templates:manage",
    "approvals:request",
    "approvals:review",
    "notifications:view",
    "reports:view",
    "reports:export",
    "audit:view",
  ],
  CONSULTOR: [
    "projects:view",
    "documents:view",
    "documents:manage",
    "approvals:request",
    "notifications:view",
    "reports:view",
  ],
  FINANZAS: [
    "projects:view",
    "documents:view",
    "approvals:request",
    "approvals:review",
    "notifications:view",
    "reports:view",
    "reports:export",
  ],
  CLIENTE: [
    "projects:view",
    "documents:view",
    "approvals:request",
    "notifications:view",
    "reports:view",
  ],
  SPONSOR: [
    "projects:view",
    "documents:view",
    "approvals:review",
    "notifications:view",
    "reports:view",
  ],
  CHANGE_MANAGER: [
    "projects:view",
    "projects:update",
    "documents:view",
    "documents:manage",
    "templates:manage",
    "approvals:request",
    "approvals:review",
    "notifications:view",
    "reports:view",
    "audit:view",
  ],
};

function getViewsForRole(role: Role): string[] {
  const permissions = new Set(ROLE_PERMISSIONS[role]);
  const views: string[] = [];

  if (permissions.has("projects:view")) views.push("Dashboard");
  if (permissions.has("notifications:view")) views.push("Notificaciones");
  if (permissions.has("approvals:request") || permissions.has("approvals:review")) views.push("Aprobaciones");
  if (permissions.has("documents:view")) views.push("Documentos y Plantillas");
  if (permissions.has("reports:view")) views.push("Reporteria");
  if (permissions.has("audit:view")) views.push("Auditoria");
  if (permissions.has("memberships:manage")) views.push("Usuarios y Roles");
  if (permissions.has("projects:view")) views.push("Clientes y Tenants");

  return views;
}
