import { useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { fetchModuleInteractions, type ModuleInteractions } from "../api/workspace";
import { appModules, getModuleByKey } from "../config/modules";

export default function ModulePlaceholder() {
  const { moduleKey } = useParams<{ moduleKey: string }>();
  const module = getModuleByKey(moduleKey);
  const [moduleInteractions, setModuleInteractions] = useState<ModuleInteractions>({
    dashboard: 0,
    notifications: 0,
    approvals: 0,
    documents: 0,
    audit: 0,
    reports: 0,
    clients: 0,
    rbac: 0,
    settings: 0,
  });

  if (!module) {
    return <Navigate to="/projects" replace />;
  }

  useEffect(() => {
    async function loadModuleInteractions() {
      try {
        const response = await fetchModuleInteractions();
        setModuleInteractions(response);
      } catch {
        // Keep defaults in placeholder if endpoint is unavailable.
      }
    }

    void loadModuleInteractions();
  }, []);

  return (
    <div style={{ padding: 24, display: "grid", gap: 12 }}>
      <div style={{ border: "1px solid #e5e7eb", borderRadius: 14, padding: 16, background: "rgba(255,255,255,0.8)" }}>
        <div style={{ color: "#51627e", fontSize: 12, marginBottom: 6 }}>Modulo</div>
        <div style={{ fontWeight: 900, fontSize: 26 }}>{module.label}</div>
        <div style={{ color: "#51627e", marginTop: 8 }}>{module.description}</div>
        <div style={{ marginTop: 10, fontSize: 12, color: "#0077b6", fontWeight: 700 }}>
          Estado: {module.status === "ready" ? "LISTO" : "EN CONSTRUCCION"}
        </div>
      </div>

      <div style={{ border: "1px solid #e5e7eb", borderRadius: 14, padding: 16, background: "rgba(255,255,255,0.8)" }}>
        <div style={{ fontWeight: 700, marginBottom: 10 }}>Roadmap de modulos</div>
        <div style={{ display: "grid", gap: 8 }}>
          {appModules.map((item) => (
            <Link
              key={item.key}
              to={item.path}
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 10,
                textDecoration: "none",
                border: "1px solid #e5e7eb",
                borderRadius: 10,
                padding: "8px 10px",
                background: "rgba(255,255,255,0.9)",
                color: "#0b1d3b",
              }}
            >
              <span>{item.label}</span>
              <span style={{ fontSize: 12, color: item.status === "ready" ? "#0f9d58" : "#ff8c00" }}>
                {moduleInteractions[item.key as keyof ModuleInteractions] ?? 0}
              </span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
