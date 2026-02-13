import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import {
  DEFAULT_WORKSPACE_SETTINGS,
  normalizeWorkspaceSettings,
  type WorkspaceSettings,
} from "./workspaceSettings";

type WorkspaceSettingsContextType = {
  settings: WorkspaceSettings;
  loading: boolean;
  saving: boolean;
  error: string;
  canManage: boolean;
  refresh: () => Promise<void>;
  updateSettings: (patch: Partial<WorkspaceSettings>) => Promise<WorkspaceSettings | null>;
};

const WorkspaceSettingsContext = createContext<WorkspaceSettingsContextType | undefined>(undefined);

export function WorkspaceSettingsProvider({ children }: { children: React.ReactNode }) {
  const { logout, hasPermission } = useAuth();
  const canManage = hasPermission("memberships:manage");

  const [settings, setSettings] = useState<WorkspaceSettings>(DEFAULT_WORKSPACE_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function refresh() {
    setLoading(true);
    setError("");
    try {
      const response = await api.get("/workspace/settings");
      setSettings(normalizeWorkspaceSettings(response.data));
    } catch (err: unknown) {
      const status =
        typeof err === "object" &&
        err !== null &&
        "response" in err &&
        typeof (err as any).response?.status === "number"
          ? (err as any).response.status
          : null;
      if (status === 401) {
        logout();
        return;
      }
      setError("No se pudieron cargar configuraciones. Usando valores por defecto.");
      setSettings(DEFAULT_WORKSPACE_SETTINGS);
    } finally {
      setLoading(false);
    }
  }

  async function updateSettings(patch: Partial<WorkspaceSettings>): Promise<WorkspaceSettings | null> {
    if (!canManage) {
      setError("No tienes permisos para actualizar configuraciones.");
      return null;
    }

    setSaving(true);
    setError("");
    try {
      const response = await api.patch("/workspace/settings", patch);
      const normalized = normalizeWorkspaceSettings(response.data);
      setSettings(normalized);
      return normalized;
    } catch (err: unknown) {
      const status =
        typeof err === "object" &&
        err !== null &&
        "response" in err &&
        typeof (err as any).response?.status === "number"
          ? (err as any).response.status
          : null;
      if (status === 401) {
        logout();
        return null;
      }
      setError("No se pudo guardar configuracion.");
      return null;
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = useMemo(
    () => ({
      settings,
      loading,
      saving,
      error,
      canManage,
      refresh,
      updateSettings,
    }),
    [settings, loading, saving, error, canManage]
  );

  return <WorkspaceSettingsContext.Provider value={value}>{children}</WorkspaceSettingsContext.Provider>;
}

export function useWorkspaceSettings() {
  const context = useContext(WorkspaceSettingsContext);
  if (!context) {
    throw new Error("useWorkspaceSettings must be used within WorkspaceSettingsProvider");
  }
  return context;
}
