export type ProjectStatus = "DRAFT" | "ACTIVE" | "ON_HOLD" | "COMPLETED" | "CANCELLED";
export type DocumentKind = "SOW" | "CHANGE_PLAN" | "MINUTES" | "DELIVERABLE" | "OTHER";
export type Role = "ADMIN" | "PM" | "CONSULTOR" | "FINANZAS" | "CLIENTE" | "SPONSOR" | "CHANGE_MANAGER";

export type WorkspaceSettings = {
  ui: {
    platformName: string;
    moduleVisibility: Record<string, boolean>;
  };
  dashboard: {
    defaultProjectStatusFilter: "ALL" | ProjectStatus;
    showPendingApprovalsPanel: boolean;
    showNotificationsPanel: boolean;
  };
  projects: {
    requireCodeOnCreate: boolean;
    defaultNewProjectStatus: ProjectStatus;
    autoOpenCreate: boolean;
  };
  notifications: {
    autoMarkAllReadOnOpen: boolean;
    refreshIntervalSec: number;
  };
  projectsExecution: {
    enableLocalPlanPersistence: boolean;
    showBudgetSection: boolean;
    showRiskSection: boolean;
    showCalendarSection: boolean;
  };
  documents: {
    defaultKindFilter: "ALL" | DocumentKind;
    enableTemplateJsonEditor: boolean;
    showStoragePath: boolean;
    maxUploadMb: number;
  };
  reports: {
    defaultStatusFilter: "ALL" | ProjectStatus;
    defaultExportFormat: "csv" | "xlsx";
  };
  audit: {
    defaultEntityTypeFilter: string;
    defaultActionFilter: string;
  };
  clients: {
    allowClientEditForNonAdmin: boolean;
  };
  rbac: {
    allowRoleManagement: boolean;
    protectedRoles: Role[];
  };
};

const MODULE_KEYS = [
  "dashboard",
  "notifications",
  "approvals",
  "documents",
  "audit",
  "reports",
  "clients",
  "rbac",
  "settings",
] as const;

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = {
  ui: {
    platformName: "ADX",
    moduleVisibility: {
      dashboard: true,
      notifications: true,
      approvals: true,
      documents: true,
      audit: true,
      reports: true,
      clients: true,
      rbac: true,
      settings: true,
    },
  },
  dashboard: {
    defaultProjectStatusFilter: "ALL",
    showPendingApprovalsPanel: true,
    showNotificationsPanel: true,
  },
  projects: {
    requireCodeOnCreate: false,
    defaultNewProjectStatus: "ACTIVE",
    autoOpenCreate: false,
  },
  notifications: {
    autoMarkAllReadOnOpen: false,
    refreshIntervalSec: 0,
  },
  projectsExecution: {
    enableLocalPlanPersistence: true,
    showBudgetSection: true,
    showRiskSection: true,
    showCalendarSection: true,
  },
  documents: {
    defaultKindFilter: "ALL",
    enableTemplateJsonEditor: true,
    showStoragePath: true,
    maxUploadMb: 10,
  },
  reports: {
    defaultStatusFilter: "ALL",
    defaultExportFormat: "xlsx",
  },
  audit: {
    defaultEntityTypeFilter: "",
    defaultActionFilter: "",
  },
  clients: {
    allowClientEditForNonAdmin: false,
  },
  rbac: {
    allowRoleManagement: true,
    protectedRoles: ["ADMIN"],
  },
};

export function normalizeWorkspaceSettings(input: unknown): WorkspaceSettings {
  const source = isRecord(input) ? input : {};
  const defaults = DEFAULT_WORKSPACE_SETTINGS;

  const moduleVisibilitySource = isRecord(source.ui) && isRecord(source.ui.moduleVisibility)
    ? source.ui.moduleVisibility
    : {};

  const moduleVisibility: Record<string, boolean> = {};
  for (const key of MODULE_KEYS) {
    const value = moduleVisibilitySource[key];
    moduleVisibility[key] = typeof value === "boolean" ? value : defaults.ui.moduleVisibility[key];
  }
  moduleVisibility.settings = true;

  const normalized: WorkspaceSettings = {
    ui: {
      platformName: asString(source.ui && isRecord(source.ui) ? source.ui.platformName : undefined, defaults.ui.platformName),
      moduleVisibility,
    },
    dashboard: {
      defaultProjectStatusFilter: asStatusOrAll(
        source.dashboard && isRecord(source.dashboard) ? source.dashboard.defaultProjectStatusFilter : undefined,
        defaults.dashboard.defaultProjectStatusFilter
      ),
      showPendingApprovalsPanel: asBoolean(
        source.dashboard && isRecord(source.dashboard) ? source.dashboard.showPendingApprovalsPanel : undefined,
        defaults.dashboard.showPendingApprovalsPanel
      ),
      showNotificationsPanel: asBoolean(
        source.dashboard && isRecord(source.dashboard) ? source.dashboard.showNotificationsPanel : undefined,
        defaults.dashboard.showNotificationsPanel
      ),
    },
    projects: {
      requireCodeOnCreate: asBoolean(
        source.projects && isRecord(source.projects) ? source.projects.requireCodeOnCreate : undefined,
        defaults.projects.requireCodeOnCreate
      ),
      defaultNewProjectStatus: asProjectStatus(
        source.projects && isRecord(source.projects) ? source.projects.defaultNewProjectStatus : undefined,
        defaults.projects.defaultNewProjectStatus
      ),
      autoOpenCreate: asBoolean(
        source.projects && isRecord(source.projects) ? source.projects.autoOpenCreate : undefined,
        defaults.projects.autoOpenCreate
      ),
    },
    notifications: {
      autoMarkAllReadOnOpen: asBoolean(
        source.notifications && isRecord(source.notifications)
          ? source.notifications.autoMarkAllReadOnOpen
          : undefined,
        defaults.notifications.autoMarkAllReadOnOpen
      ),
      refreshIntervalSec: asNumber(
        source.notifications && isRecord(source.notifications)
          ? source.notifications.refreshIntervalSec
          : undefined,
        defaults.notifications.refreshIntervalSec,
        0,
        3600
      ),
    },
    projectsExecution: {
      enableLocalPlanPersistence: asBoolean(
        source.projectsExecution && isRecord(source.projectsExecution)
          ? source.projectsExecution.enableLocalPlanPersistence
          : undefined,
        defaults.projectsExecution.enableLocalPlanPersistence
      ),
      showBudgetSection: asBoolean(
        source.projectsExecution && isRecord(source.projectsExecution)
          ? source.projectsExecution.showBudgetSection
          : undefined,
        defaults.projectsExecution.showBudgetSection
      ),
      showRiskSection: asBoolean(
        source.projectsExecution && isRecord(source.projectsExecution)
          ? source.projectsExecution.showRiskSection
          : undefined,
        defaults.projectsExecution.showRiskSection
      ),
      showCalendarSection: asBoolean(
        source.projectsExecution && isRecord(source.projectsExecution)
          ? source.projectsExecution.showCalendarSection
          : undefined,
        defaults.projectsExecution.showCalendarSection
      ),
    },
    documents: {
      defaultKindFilter: asDocumentKindOrAll(
        source.documents && isRecord(source.documents) ? source.documents.defaultKindFilter : undefined,
        defaults.documents.defaultKindFilter
      ),
      enableTemplateJsonEditor: asBoolean(
        source.documents && isRecord(source.documents) ? source.documents.enableTemplateJsonEditor : undefined,
        defaults.documents.enableTemplateJsonEditor
      ),
      showStoragePath: asBoolean(
        source.documents && isRecord(source.documents) ? source.documents.showStoragePath : undefined,
        defaults.documents.showStoragePath
      ),
      maxUploadMb: asNumber(
        source.documents && isRecord(source.documents) ? source.documents.maxUploadMb : undefined,
        defaults.documents.maxUploadMb,
        1,
        200
      ),
    },
    reports: {
      defaultStatusFilter: asStatusOrAll(
        source.reports && isRecord(source.reports) ? source.reports.defaultStatusFilter : undefined,
        defaults.reports.defaultStatusFilter
      ),
      defaultExportFormat:
        source.reports &&
        isRecord(source.reports) &&
        (source.reports.defaultExportFormat === "csv" || source.reports.defaultExportFormat === "xlsx")
          ? source.reports.defaultExportFormat
          : defaults.reports.defaultExportFormat,
    },
    audit: {
      defaultEntityTypeFilter: asString(
        source.audit && isRecord(source.audit) ? source.audit.defaultEntityTypeFilter : undefined,
        defaults.audit.defaultEntityTypeFilter
      ),
      defaultActionFilter: asString(
        source.audit && isRecord(source.audit) ? source.audit.defaultActionFilter : undefined,
        defaults.audit.defaultActionFilter
      ),
    },
    clients: {
      allowClientEditForNonAdmin: asBoolean(
        source.clients && isRecord(source.clients)
          ? source.clients.allowClientEditForNonAdmin
          : undefined,
        defaults.clients.allowClientEditForNonAdmin
      ),
    },
    rbac: {
      allowRoleManagement: asBoolean(
        source.rbac && isRecord(source.rbac) ? source.rbac.allowRoleManagement : undefined,
        defaults.rbac.allowRoleManagement
      ),
      protectedRoles: normalizeRoles(
        source.rbac && isRecord(source.rbac) ? source.rbac.protectedRoles : undefined,
        defaults.rbac.protectedRoles
      ),
    },
  };

  return normalized;
}

function isRecord(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asString(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return trimmed ? trimmed : fallback;
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function asNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || Number.isNaN(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function asProjectStatus(value: unknown, fallback: ProjectStatus): ProjectStatus {
  return value === "DRAFT" ||
    value === "ACTIVE" ||
    value === "ON_HOLD" ||
    value === "COMPLETED" ||
    value === "CANCELLED"
    ? value
    : fallback;
}

function asStatusOrAll(value: unknown, fallback: "ALL" | ProjectStatus): "ALL" | ProjectStatus {
  return value === "ALL" ? "ALL" : asProjectStatus(value, fallback === "ALL" ? "ACTIVE" : fallback);
}

function asDocumentKindOrAll(
  value: unknown,
  fallback: "ALL" | DocumentKind
): "ALL" | DocumentKind {
  if (value === "ALL") return "ALL";
  if (value === "SOW" || value === "CHANGE_PLAN" || value === "MINUTES" || value === "DELIVERABLE" || value === "OTHER") {
    return value;
  }
  return fallback;
}

function normalizeRoles(value: unknown, fallback: Role[]): Role[] {
  const roles = Array.isArray(value)
    ? value.filter(
        (item) =>
          item === "ADMIN" ||
          item === "PM" ||
          item === "CONSULTOR" ||
          item === "FINANZAS" ||
          item === "CLIENTE" ||
          item === "SPONSOR" ||
          item === "CHANGE_MANAGER"
      )
    : [...fallback];
  if (!roles.includes("ADMIN")) roles.push("ADMIN");
  return roles as Role[];
}
