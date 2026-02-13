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

type MemberItem = {
  id: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  user: { id: string; name: string; email: string };
};

type MemberDraft = {
  role: Role;
  isActive: boolean;
  dirty: boolean;
};

type HttpError = {
  response?: {
    status?: number;
    data?: { error?: string };
  };
};

const ROLE_OPTIONS: Role[] = [
  "ADMIN",
  "PM",
  "CONSULTOR",
  "FINANZAS",
  "CLIENTE",
  "SPONSOR",
  "CHANGE_MANAGER",
];

export default function UsersRolesPage() {
  const { logout, hasPermission } = useAuth();
  const { settings } = useWorkspaceSettings();
  const canManageRoles = hasPermission("memberships:manage") && settings.rbac.allowRoleManagement;

  const [workspace, setWorkspace] = useState<WorkspaceCurrent | null>(null);
  const [members, setMembers] = useState<MemberItem[]>([]);
  const [drafts, setDrafts] = useState<Record<string, MemberDraft>>({});
  const [savingById, setSavingById] = useState<Record<string, boolean>>({});

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<Role | "">("");
  const [statusFilter, setStatusFilter] = useState<"active" | "inactive" | "">("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);

  const filteredMembers = useMemo(() => {
    const term = search.trim().toLowerCase();
    return members.filter((member) => {
      if (roleFilter && member.role !== roleFilter) return false;
      if (statusFilter === "active" && !member.isActive) return false;
      if (statusFilter === "inactive" && member.isActive) return false;
      if (!term) return true;
      return (
        member.user.name.toLowerCase().includes(term) ||
        member.user.email.toLowerCase().includes(term) ||
        translateRole(member.role).toLowerCase().includes(term)
      );
    });
  }, [members, roleFilter, search, statusFilter]);

  const summary = useMemo(() => {
    const active = members.filter((member) => member.isActive).length;
    const admins = members.filter((member) => member.role === "ADMIN" && member.isActive).length;
    const byRole = ROLE_OPTIONS.map((role) => ({
      role,
      count: members.filter((member) => member.role === role).length,
    }));
    return { active, admins, byRole };
  }, [members]);

  function initDrafts(items: MemberItem[]) {
    const next: Record<string, MemberDraft> = {};
    for (const member of items) {
      next[member.id] = {
        role: member.role,
        isActive: member.isActive,
        dirty: false,
      };
    }
    setDrafts(next);
  }

  async function load() {
    setLoading(true);
    setError("");
    setForbidden(false);

    try {
      const workspaceRes = await api.get<WorkspaceCurrent>("/workspace/current");
      setWorkspace(workspaceRes.data);

      if (!canManageRoles) {
        setForbidden(true);
        setMembers([]);
        setDrafts({});
        return;
      }

      const membersRes = await api.get<MemberItem[]>("/workspace/members");
      const items = membersRes.data ?? [];
      setMembers(items);
      initDrafts(items);
    } catch (err: unknown) {
      const details = err as HttpError;
      if (details.response?.status === 401) {
        logout();
        return;
      }
      if (details.response?.status === 403) {
        setForbidden(true);
        return;
      }
      setError(details.response?.data?.error ?? "No se pudo cargar usuarios y roles");
    } finally {
      setLoading(false);
    }
  }

  function updateDraft(memberId: string, patch: Partial<MemberDraft>) {
    setDrafts((prev) => {
      const current = prev[memberId];
      if (!current) return prev;
      const next: MemberDraft = {
        role: patch.role ?? current.role,
        isActive: patch.isActive ?? current.isActive,
        dirty: true,
      };
      return { ...prev, [memberId]: next };
    });
  }

  function resetDraft(member: MemberItem) {
    setDrafts((prev) => ({
      ...prev,
      [member.id]: {
        role: member.role,
        isActive: member.isActive,
        dirty: false,
      },
    }));
  }

  async function saveMember(member: MemberItem) {
    const draft = drafts[member.id];
    if (!draft || !draft.dirty) return;
    if (!canManageRoles) {
      setError("La gestion de roles esta deshabilitada por configuracion.");
      return;
    }
    const memberIsProtected = settings.rbac.protectedRoles.includes(member.role);
    const triesRoleChange = draft.role !== member.role;
    const triesDisable = draft.isActive !== member.isActive && !draft.isActive;
    if (memberIsProtected && (triesRoleChange || triesDisable)) {
      setError(`El rol ${member.role} esta protegido en configuracion.`);
      return;
    }

    setSavingById((prev) => ({ ...prev, [member.id]: true }));
    setError("");

    try {
      await api.patch(`/workspace/members/${member.id}`, {
        role: draft.role,
        isActive: draft.isActive,
      });
      await load();
    } catch (err: unknown) {
      const details = err as HttpError;
      setError(details.response?.data?.error ?? "No se pudo actualizar la membresia");
    } finally {
      setSavingById((prev) => ({ ...prev, [member.id]: false }));
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div style={{ padding: 24, display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <div>
          <div style={{ fontWeight: 900, fontSize: 26 }}>Usuarios y Roles</div>
          <div style={{ color: "#51627e", fontSize: 13 }}>
            Gestion de membresias del tenant, roles y estado de acceso
          </div>
        </div>
        <button onClick={() => void load()} style={{ padding: "8px 12px" }}>
          Refrescar
        </button>
      </div>

      {loading && <div>Cargando...</div>}
      {error && <div style={{ color: "#b91c1c" }}>{error}</div>}

      {!loading && !error && forbidden && (
        <div style={{ border: "1px dashed #bbcced", borderRadius: 12, padding: 12, color: "#51627e" }}>
          No tienes permisos para administrar usuarios y roles en este tenant.
        </div>
      )}

      {!loading && !error && !forbidden && (
        <>
          <div className="kpi-grid">
            <MetricCard label="Miembros totales" value={members.length} />
            <MetricCard label="Miembros activos" value={summary.active} />
            <MetricCard label="Admins activos" value={summary.admins} />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <section
              style={{
                border: "1px solid #d7e2f3",
                borderRadius: 14,
                padding: 12,
                background: "rgba(255,255,255,0.82)",
              }}
            >
              <div style={{ fontWeight: 800, marginBottom: 8 }}>Contexto tenant</div>
              <div style={{ display: "grid", gap: 6 }}>
                <div>
                  <strong>Tenant:</strong> {workspace?.tenant.name ?? "-"}
                </div>
                <div>
                  <strong>Slug:</strong> {workspace?.tenant.slug ?? "-"}
                </div>
                <div>
                  <strong>Tu rol:</strong> {translateRole(workspace?.membership.role)}
                </div>
                <div>
                  <strong>Tu usuario:</strong> {workspace?.user.name ?? "-"} ({workspace?.user.email ?? "-"})
                </div>
              </div>
            </section>

            <section
              style={{
                border: "1px solid #d7e2f3",
                borderRadius: 14,
                padding: 12,
                background: "rgba(255,255,255,0.82)",
              }}
            >
              <div style={{ fontWeight: 800, marginBottom: 8 }}>Distribucion por rol</div>
              <div style={{ display: "grid", gap: 6 }}>
                {summary.byRole.map((item) => (
                  <div
                    key={item.role}
                    style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #edf2fb", paddingBottom: 5 }}
                  >
                    <span>{translateRole(item.role)}</span>
                    <span style={{ fontWeight: 700 }}>{item.count}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>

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
            <div style={{ fontWeight: 800 }}>Miembros del tenant</div>

            <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr 1fr auto", gap: 8 }}>
              <input
                placeholder="Buscar por nombre, correo o rol"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <select value={roleFilter} onChange={(event) => setRoleFilter((event.target.value || "") as Role | "")}>
                <option value="">Todos los roles</option>
                {ROLE_OPTIONS.map((role) => (
                  <option key={role} value={role}>
                    {translateRole(role)}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter((event.target.value || "") as "active" | "inactive" | "")}
              >
                <option value="">Todos los estados</option>
                <option value="active">Activos</option>
                <option value="inactive">Inactivos</option>
              </select>
              <button onClick={() => { setSearch(""); setRoleFilter(""); setStatusFilter(""); }}>
                Limpiar
              </button>
            </div>

            <div style={{ display: "grid", gap: 8 }}>
              {filteredMembers.map((member) => {
                const draft = drafts[member.id];
                const saving = Boolean(savingById[member.id]);
                const dirty = Boolean(draft?.dirty);
                return (
                  <article
                    key={member.id}
                    style={{ border: "1px solid #edf2fb", borderRadius: 10, padding: 10, background: "rgba(255,255,255,0.72)" }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <div>
                        <div style={{ fontWeight: 700 }}>{member.user.name}</div>
                        <div style={{ color: "#51627e", fontSize: 12 }}>{member.user.email}</div>
                      </div>
                      <div style={{ color: member.isActive ? "#0f9d58" : "#b56a00", fontSize: 12, fontWeight: 700 }}>
                        {member.isActive ? "ACTIVO" : "INACTIVO"}
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto auto", gap: 8, marginTop: 8 }}>
                      <select
                        value={draft?.role ?? member.role}
                        onChange={(event) => updateDraft(member.id, { role: event.target.value as Role })}
                        disabled={member.id === workspace?.membership.id || saving || !canManageRoles}
                      >
                        {ROLE_OPTIONS.map((role) => (
                          <option key={role} value={role}>
                            {translateRole(role)}
                          </option>
                        ))}
                      </select>

                      <select
                        value={(draft?.isActive ?? member.isActive) ? "active" : "inactive"}
                        onChange={(event) => updateDraft(member.id, { isActive: event.target.value === "active" })}
                        disabled={member.id === workspace?.membership.id || saving || !canManageRoles}
                      >
                        <option value="active">Activo</option>
                        <option value="inactive">Inactivo</option>
                      </select>

                      <button
                        onClick={() => void saveMember(member)}
                        disabled={!dirty || saving || member.id === workspace?.membership.id || !canManageRoles}
                        style={{ padding: "6px 10px" }}
                      >
                        {saving ? "Guardando..." : "Guardar"}
                      </button>

                      <button
                        onClick={() => resetDraft(member)}
                        disabled={!dirty || saving || member.id === workspace?.membership.id || !canManageRoles}
                        style={{ padding: "6px 10px", background: "linear-gradient(110deg, #7d8ba3, #51627e)" }}
                      >
                        Revertir
                      </button>
                    </div>

                    <div style={{ marginTop: 6, color: "#7d8ba3", fontSize: 11 }}>
                      Rol actual: {translateRole(member.role)} | Alta: {new Date(member.createdAt).toLocaleDateString()} |
                      Ultima actualizacion: {new Date(member.updatedAt).toLocaleString()}
                    </div>

                    {member.id === workspace?.membership.id && (
                      <div style={{ marginTop: 5, color: "#7d8ba3", fontSize: 11 }}>
                        Tu propia membresia no se edita desde este modulo.
                      </div>
                    )}
                  </article>
                );
              })}

              {filteredMembers.length === 0 && (
                <div style={{ color: "#51627e", border: "1px dashed #bbcced", borderRadius: 10, padding: 10 }}>
                  No hay miembros para los filtros seleccionados.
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

function translateRole(role: Role | undefined): string {
  switch (role) {
    case "ADMIN":
      return "Admin";
    case "PM":
      return "Project Manager";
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
