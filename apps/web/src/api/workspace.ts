import { api } from "./client";

export type Role =
  | "ADMIN"
  | "PM"
  | "CONSULTOR"
  | "FINANZAS"
  | "CLIENTE"
  | "SPONSOR"
  | "CHANGE_MANAGER";

export type TenantSummary = {
  id: string;
  name: string;
  slug: string;
};

export type MembershipSummary = {
  id: string;
  role: Role;
  tenant: TenantSummary;
};

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  role: Role;
  tenant: TenantSummary;
  memberships: MembershipSummary[];
  permissions: string[];
};

export type LoginResponse = {
  token: string;
  user: AuthUser;
};

export type DashboardMetrics = {
  projectCount: number;
  pendingApprovals: number;
  overdueApprovals: number;
  documentCount: number;
  unreadNotifications: number;
};

export type ModuleInteractions = {
  dashboard: number;
  notifications: number;
  approvals: number;
  documents: number;
  audit: number;
  reports: number;
  clients: number;
  rbac: number;
  settings: number;
};

export async function fetchDashboard(): Promise<DashboardMetrics> {
  const response = await api.get("/reports/dashboard");
  return response.data as DashboardMetrics;
}

export async function fetchModuleInteractions(): Promise<ModuleInteractions> {
  const response = await api.get("/workspace/module-interactions");
  return response.data as ModuleInteractions;
}

export async function fetchPortfolio(): Promise<
  Array<{
    projectId: string;
    projectName: string;
    projectCode: string | null;
    projectStatus: string;
    clientName: string;
    approvalsTotal: number;
    approvalsPending: number;
    documentsTotal: number;
  }>
> {
  const response = await api.get("/reports/portfolio");
  return response.data;
}

export async function fetchPendingApprovals(): Promise<
  Array<{
    id: string;
    type: string;
    title: string;
    status: string;
    dueAt: string | null;
    project: { id: string; name: string };
  }>
> {
  const response = await api.get("/approvals", { params: { status: "PENDING" } });
  return response.data;
}

export async function fetchNotifications(): Promise<
  Array<{
    id: string;
    title: string;
    message: string;
    type: string;
    status: string;
    dueAt: string | null;
  }>
> {
  const response = await api.get("/notifications");
  return response.data;
}

export async function fetchNotificationSummary(): Promise<{
  pending: number;
  sent: number;
  read: number;
  total: number;
}> {
  const response = await api.get("/notifications/summary");
  return response.data;
}

export async function markNotificationAsRead(id: string): Promise<void> {
  await api.patch(`/notifications/${id}/read`);
}

export async function markAllNotificationsAsRead(): Promise<{ updated: number; at: string }> {
  const response = await api.patch("/notifications/read-all");
  return response.data;
}
