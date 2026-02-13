import { promises as fs } from "node:fs";
import path from "node:path";
import { Role } from "@prisma/client";

type SettingsData = Record<string, WorkspaceSettings>;

type WorkspaceSettings = {
  ui: {
    platformName: string;
    moduleVisibility: Record<string, boolean>;
  };
  dashboard: {
    defaultProjectStatusFilter: "ALL" | "DRAFT" | "ACTIVE" | "ON_HOLD" | "COMPLETED" | "CANCELLED";
    showPendingApprovalsPanel: boolean;
    showNotificationsPanel: boolean;
  };
  projects: {
    requireCodeOnCreate: boolean;
    defaultNewProjectStatus: "DRAFT" | "ACTIVE" | "ON_HOLD" | "COMPLETED" | "CANCELLED";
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
    defaultKindFilter: "ALL" | "SOW" | "CHANGE_PLAN" | "MINUTES" | "DELIVERABLE" | "OTHER";
    enableTemplateJsonEditor: boolean;
    showStoragePath: boolean;
    maxUploadMb: number;
  };
  reports: {
    defaultStatusFilter: "ALL" | "DRAFT" | "ACTIVE" | "ON_HOLD" | "COMPLETED" | "CANCELLED";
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

const SETTINGS_FILE = path.resolve(process.cwd(), "data", "workspace-settings.json");

const DEFAULT_MODULE_VISIBILITY: Record<string, boolean> = {
  dashboard: true,
  notifications: true,
  approvals: true,
  documents: true,
  audit: true,
  reports: true,
  clients: true,
  rbac: true,
  settings: true,
};

const DEFAULT_SETTINGS: WorkspaceSettings = {
  ui: {
    platformName: "ADX",
    moduleVisibility: DEFAULT_MODULE_VISIBILITY,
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

const PROJECT_STATUSES = new Set(["ALL", "DRAFT", "ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"]);
const DOCUMENT_KINDS = new Set(["ALL", "SOW", "CHANGE_PLAN", "MINUTES", "DELIVERABLE", "OTHER"]);
const EXPORT_FORMATS = new Set(["csv", "xlsx"]);
const MODULE_KEYS = new Set(Object.keys(DEFAULT_MODULE_VISIBILITY));
const ROLES = new Set<Role>([
  "ADMIN",
  "PM",
  "CONSULTOR",
  "FINANZAS",
  "CLIENTE",
  "SPONSOR",
  "CHANGE_MANAGER",
]);

export async function getWorkspaceSettings(tenantId: string): Promise<WorkspaceSettings> {
  const all = await readAllSettings();
  return normalizeSettings(all[tenantId]);
}

export async function patchWorkspaceSettings(
  tenantId: string,
  patch: unknown
): Promise<WorkspaceSettings> {
  const all = await readAllSettings();
  const current = normalizeSettings(all[tenantId]);
  const next = applyPatch(current, patch);
  all[tenantId] = next;
  await writeAllSettings(all);
  return next;
}

async function readAllSettings(): Promise<SettingsData> {
  try {
    const raw = await fs.readFile(SETTINGS_FILE, "utf-8");
    const parsed = JSON.parse(raw) as SettingsData;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function writeAllSettings(data: SettingsData): Promise<void> {
  const directory = path.dirname(SETTINGS_FILE);
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(SETTINGS_FILE, JSON.stringify(data, null, 2), "utf-8");
}

function applyPatch(current: WorkspaceSettings, patch: unknown): WorkspaceSettings {
  if (!isRecord(patch)) return current;
  const merged = deepMerge(current, patch);
  return normalizeSettings(merged);
}

function normalizeSettings(input: unknown): WorkspaceSettings {
  const source = isRecord(input) ? input : {};
  const ui = isRecord(source.ui) ? source.ui : {};
  const dashboard = isRecord(source.dashboard) ? source.dashboard : {};
  const projects = isRecord(source.projects) ? source.projects : {};
  const notifications = isRecord(source.notifications) ? source.notifications : {};
  const projectsExecution = isRecord(source.projectsExecution) ? source.projectsExecution : {};
  const documents = isRecord(source.documents) ? source.documents : {};
  const reports = isRecord(source.reports) ? source.reports : {};
  const audit = isRecord(source.audit) ? source.audit : {};
  const clients = isRecord(source.clients) ? source.clients : {};
  const rbac = isRecord(source.rbac) ? source.rbac : {};

  const moduleVisibilityInput = isRecord(ui.moduleVisibility) ? ui.moduleVisibility : {};
  const moduleVisibility: Record<string, boolean> = {};
  for (const key of Object.keys(DEFAULT_MODULE_VISIBILITY)) {
    const value = moduleVisibilityInput[key];
    moduleVisibility[key] =
      typeof value === "boolean" ? value : DEFAULT_MODULE_VISIBILITY[key];
  }
  moduleVisibility.settings = true;

  const protectedRolesInput = Array.isArray(rbac.protectedRoles) ? rbac.protectedRoles : [];
  const protectedRoles: Role[] = protectedRolesInput
    .filter((role) => typeof role === "string" && ROLES.has(role as Role))
    .map((role) => role as Role);

  if (!protectedRoles.includes("ADMIN")) {
    protectedRoles.push("ADMIN");
  }

  return {
    ui: {
      platformName: asString(ui.platformName, DEFAULT_SETTINGS.ui.platformName, 48),
      moduleVisibility,
    },
    dashboard: {
      defaultProjectStatusFilter: asEnum(
        dashboard.defaultProjectStatusFilter,
        PROJECT_STATUSES,
        DEFAULT_SETTINGS.dashboard.defaultProjectStatusFilter
      ) as WorkspaceSettings["dashboard"]["defaultProjectStatusFilter"],
      showPendingApprovalsPanel: asBool(
        dashboard.showPendingApprovalsPanel,
        DEFAULT_SETTINGS.dashboard.showPendingApprovalsPanel
      ),
      showNotificationsPanel: asBool(
        dashboard.showNotificationsPanel,
        DEFAULT_SETTINGS.dashboard.showNotificationsPanel
      ),
    },
    projects: {
      requireCodeOnCreate: asBool(
        projects.requireCodeOnCreate,
        DEFAULT_SETTINGS.projects.requireCodeOnCreate
      ),
      defaultNewProjectStatus: asEnum(
        projects.defaultNewProjectStatus,
        new Set(["DRAFT", "ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"]),
        DEFAULT_SETTINGS.projects.defaultNewProjectStatus
      ) as WorkspaceSettings["projects"]["defaultNewProjectStatus"],
      autoOpenCreate: asBool(projects.autoOpenCreate, DEFAULT_SETTINGS.projects.autoOpenCreate),
    },
    notifications: {
      autoMarkAllReadOnOpen: asBool(
        notifications.autoMarkAllReadOnOpen,
        DEFAULT_SETTINGS.notifications.autoMarkAllReadOnOpen
      ),
      refreshIntervalSec: asNumber(
        notifications.refreshIntervalSec,
        DEFAULT_SETTINGS.notifications.refreshIntervalSec,
        0,
        3600
      ),
    },
    projectsExecution: {
      enableLocalPlanPersistence: asBool(
        projectsExecution.enableLocalPlanPersistence,
        DEFAULT_SETTINGS.projectsExecution.enableLocalPlanPersistence
      ),
      showBudgetSection: asBool(
        projectsExecution.showBudgetSection,
        DEFAULT_SETTINGS.projectsExecution.showBudgetSection
      ),
      showRiskSection: asBool(
        projectsExecution.showRiskSection,
        DEFAULT_SETTINGS.projectsExecution.showRiskSection
      ),
      showCalendarSection: asBool(
        projectsExecution.showCalendarSection,
        DEFAULT_SETTINGS.projectsExecution.showCalendarSection
      ),
    },
    documents: {
      defaultKindFilter: asEnum(
        documents.defaultKindFilter,
        DOCUMENT_KINDS,
        DEFAULT_SETTINGS.documents.defaultKindFilter
      ) as WorkspaceSettings["documents"]["defaultKindFilter"],
      enableTemplateJsonEditor: asBool(
        documents.enableTemplateJsonEditor,
        DEFAULT_SETTINGS.documents.enableTemplateJsonEditor
      ),
      showStoragePath: asBool(documents.showStoragePath, DEFAULT_SETTINGS.documents.showStoragePath),
      maxUploadMb: asNumber(
        documents.maxUploadMb,
        DEFAULT_SETTINGS.documents.maxUploadMb,
        1,
        200
      ),
    },
    reports: {
      defaultStatusFilter: asEnum(
        reports.defaultStatusFilter,
        PROJECT_STATUSES,
        DEFAULT_SETTINGS.reports.defaultStatusFilter
      ) as WorkspaceSettings["reports"]["defaultStatusFilter"],
      defaultExportFormat: asEnum(
        reports.defaultExportFormat,
        EXPORT_FORMATS,
        DEFAULT_SETTINGS.reports.defaultExportFormat
      ) as WorkspaceSettings["reports"]["defaultExportFormat"],
    },
    audit: {
      defaultEntityTypeFilter: asString(
        audit.defaultEntityTypeFilter,
        DEFAULT_SETTINGS.audit.defaultEntityTypeFilter,
        100
      ),
      defaultActionFilter: asString(
        audit.defaultActionFilter,
        DEFAULT_SETTINGS.audit.defaultActionFilter,
        100
      ),
    },
    clients: {
      allowClientEditForNonAdmin: asBool(
        clients.allowClientEditForNonAdmin,
        DEFAULT_SETTINGS.clients.allowClientEditForNonAdmin
      ),
    },
    rbac: {
      allowRoleManagement: asBool(
        rbac.allowRoleManagement,
        DEFAULT_SETTINGS.rbac.allowRoleManagement
      ),
      protectedRoles,
    },
  };
}

function deepMerge(target: unknown, source: unknown): Record<string, unknown> {
  const base = isRecord(target) ? { ...target } : {};
  if (!isRecord(source)) return base;

  for (const [key, value] of Object.entries(source)) {
    if (key === "moduleVisibility" && isRecord(value)) {
      const next: Record<string, unknown> = isRecord(base[key]) ? { ...base[key] } : {};
      for (const [moduleKey, moduleValue] of Object.entries(value)) {
        if (MODULE_KEYS.has(moduleKey) && typeof moduleValue === "boolean") {
          next[moduleKey] = moduleValue;
        }
      }
      base[key] = next;
      continue;
    }

    if (isRecord(value) && isRecord(base[key])) {
      base[key] = deepMerge(base[key], value);
      continue;
    }

    base[key] = value as unknown;
  }

  return base;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asString(value: unknown, fallback: string, maxLength: number): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLength);
}

function asBool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function asNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number
): number {
  if (typeof value !== "number" || Number.isNaN(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function asEnum<T extends string>(value: unknown, allowed: Set<T>, fallback: T): T {
  return typeof value === "string" && allowed.has(value as T) ? (value as T) : fallback;
}
