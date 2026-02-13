export type AppModuleStatus = "ready" | "planned";

export type AppModule = {
  key: string;
  label: string;
  path: string;
  status: AppModuleStatus;
  description: string;
};

export const appModules: AppModule[] = [
  {
    key: "dashboard",
    label: "Dashboard",
    path: "/projects",
    status: "ready",
    description: "Vista general de proyectos, KPIs y pendientes.",
  },
  {
    key: "notifications",
    label: "Notificaciones",
    path: "/notifications",
    status: "ready",
    description: "Centro de alertas, recordatorios y aprobaciones pendientes.",
  },
  {
    key: "approvals",
    label: "Proyectos",
    path: "/approvals",
    status: "ready",
    description: "Plan maestro para ejecutar proyectos con hitos, riesgos, presupuesto y seguimiento.",
  },
  {
    key: "documents",
    label: "Documentos y Plantillas",
    path: "/modules/documents",
    status: "ready",
    description: "Repositorio documental por proyecto con versionado y plantillas.",
  },
  {
    key: "audit",
    label: "Auditoria",
    path: "/modules/audit",
    status: "ready",
    description: "Historial de cambios, evidencias y trazabilidad completa.",
  },
  {
    key: "reports",
    label: "Reporteria",
    path: "/modules/reports",
    status: "ready",
    description: "Reportes por cliente/proyecto/portfolio y exportaciones.",
  },
  {
    key: "clients",
    label: "Clientes y Tenants",
    path: "/modules/clients",
    status: "ready",
    description: "Gestion multi-cliente, multi-tenant y contexto organizacional.",
  },
  {
    key: "rbac",
    label: "Usuarios y Roles",
    path: "/modules/rbac",
    status: "ready",
    description: "Administracion de permisos, roles y membresias.",
  },
  {
    key: "settings",
    label: "Configuracion",
    path: "/modules/settings",
    status: "ready",
    description: "Panel de control global para parametros, visibilidad y reglas por modulo.",
  },
];

export function getModuleByKey(key: string | undefined): AppModule | undefined {
  if (!key) return undefined;
  return appModules.find((module) => module.key === key);
}
