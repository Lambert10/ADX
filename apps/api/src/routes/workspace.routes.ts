import { Router } from "express";
import { Prisma, Role } from "@prisma/client";
import { prisma } from "../db/prisma";
import { requireAuth } from "../middlewares/requireAuth";
import { requirePermission } from "../middlewares/requirePermission";
import { PERMISSIONS } from "../auth/permissions";
import { getWorkspaceSettings, patchWorkspaceSettings } from "../services/workspaceSettings";
import { writeAuditLog } from "../services/audit";

const router = Router();

router.get("/current", requireAuth, async (req, res) => {
  const auth = req.auth!;
  const membership = await prisma.membership.findUnique({
    where: { id: auth.membershipId },
    include: {
      tenant: true,
      user: { select: { id: true, email: true, name: true } },
    },
  });

  if (!membership || !membership.isActive) {
    return res.status(404).json({ error: "Membresia no encontrada" });
  }

  return res.json({
    tenant: membership.tenant,
    membership: {
      id: membership.id,
      role: membership.role,
    },
    user: membership.user,
  });
});

router.get("/settings", requireAuth, async (req, res) => {
  const settings = await getWorkspaceSettings(req.auth!.tenantId);
  return res.json(settings);
});

router.get("/module-interactions", requireAuth, async (req, res) => {
  const auth = req.auth!;
  const tenantId = auth.tenantId;

  const [
    projectCount,
    pendingApprovals,
    documentCount,
    unreadNotifications,
    auditEvents,
    clientsCount,
    membersCount,
    settingsUpdates,
  ] = await Promise.all([
    prisma.project.count({ where: { tenantId } }),
    prisma.approvalRequest.count({ where: { tenantId, status: "PENDING" } }),
    prisma.document.count({ where: { tenantId } }),
    prisma.notification.count({
      where: {
        tenantId,
        membershipId: auth.membershipId,
        status: { not: "READ" },
      },
    }),
    prisma.auditLog.count({ where: { tenantId } }),
    prisma.clientAccount.count({ where: { tenantId } }),
    prisma.membership.count({ where: { tenantId, isActive: true } }),
    prisma.auditLog.count({
      where: {
        tenantId,
        entityType: "WorkspaceSettings",
      },
    }),
  ]);

  return res.json({
    dashboard: projectCount,
    notifications: unreadNotifications,
    approvals: pendingApprovals,
    documents: documentCount,
    audit: auditEvents,
    reports: projectCount,
    clients: clientsCount,
    rbac: membersCount,
    settings: settingsUpdates,
  });
});

router.patch(
  "/settings",
  requireAuth,
  requirePermission(PERMISSIONS.MEMBERSHIP_MANAGE),
  async (req, res) => {
    const body = req.body as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ error: "Body invalido para settings" });
    }

    const settings = await patchWorkspaceSettings(req.auth!.tenantId, body);
    await writeAuditLog({
      tenantId: req.auth!.tenantId,
      actorMembershipId: req.auth!.membershipId,
      entityType: "WorkspaceSettings",
      entityId: req.auth!.tenantId,
      action: "workspace.settings.update",
      newData: settings,
    });
    return res.json(settings);
  }
);

router.get("/clients", requireAuth, requirePermission(PERMISSIONS.PROJECT_VIEW), async (req, res) => {
  const clients = await prisma.clientAccount.findMany({
    where: { tenantId: req.auth!.tenantId },
    include: {
      _count: {
        select: { projects: true },
      },
    },
    orderBy: [{ name: "asc" }],
  });
  return res.json(clients);
});

router.post("/clients", requireAuth, requirePermission(PERMISSIONS.PROJECT_CREATE), async (req, res) => {
  const { name, code, email, phone, accessRole } = req.body as {
    name?: string;
    code?: string;
    email?: string;
    phone?: string;
    accessRole?: Role;
  };
  if (!name?.trim()) {
    return res.status(400).json({ error: "name es requerido" });
  }
  if (email && !isValidEmail(email)) {
    return res.status(400).json({ error: "email invalido" });
  }
  if (accessRole !== undefined && !isRole(accessRole)) {
    return res.status(400).json({ error: "accessRole invalido" });
  }

  try {
    const client = await prisma.clientAccount.create({
      data: {
        tenantId: req.auth!.tenantId,
        name: name.trim(),
        code: code?.trim() || null,
        email: normalizeOptional(email),
        phone: normalizeOptional(phone),
        accessRole: accessRole ?? "CLIENTE",
      },
      include: {
        _count: {
          select: { projects: true },
        },
      },
    });

    return res.status(201).json(client);
  } catch (error: unknown) {
    if (isUniqueConstraintError(error)) {
      return res.status(409).json({ error: "Ya existe un cliente con ese nombre o codigo" });
    }
    throw error;
  }
});

router.patch("/clients/:id", requireAuth, async (req, res) => {
  if (req.auth!.role !== "ADMIN") {
    return res.status(403).json({ error: "Solo administradores pueden editar clientes" });
  }

  const { id } = req.params;
  const { name, code, email, phone, accessRole } = req.body as {
    name?: string;
    code?: string;
    email?: string;
    phone?: string;
    accessRole?: Role;
  };

  if (!name?.trim()) {
    return res.status(400).json({ error: "name es requerido" });
  }
  if (email && !isValidEmail(email)) {
    return res.status(400).json({ error: "email invalido" });
  }
  if (accessRole !== undefined && !isRole(accessRole)) {
    return res.status(400).json({ error: "accessRole invalido" });
  }

  try {
    const client = await prisma.clientAccount.updateMany({
      where: { id, tenantId: req.auth!.tenantId },
      data: {
        name: name.trim(),
        code: code?.trim() || null,
        email: normalizeOptional(email),
        phone: normalizeOptional(phone),
        accessRole: accessRole ?? "CLIENTE",
      },
    });

    if (client.count === 0) {
      return res.status(404).json({ error: "Cliente no encontrado" });
    }

    const updatedClient = await prisma.clientAccount.findFirst({
      where: { id, tenantId: req.auth!.tenantId },
      include: {
        _count: {
          select: { projects: true },
        },
      },
    });

    return res.json(updatedClient);
  } catch (error: unknown) {
    if (isUniqueConstraintError(error)) {
      return res.status(409).json({ error: "Ya existe un cliente con ese nombre o codigo" });
    }
    throw error;
  }
});

router.get(
  "/members",
  requireAuth,
  requirePermission(PERMISSIONS.MEMBERSHIP_MANAGE),
  async (req, res) => {
    const members = await prisma.membership.findMany({
      where: { tenantId: req.auth!.tenantId },
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    });

    return res.json(members);
  }
);

router.patch(
  "/members/:id",
  requireAuth,
  requirePermission(PERMISSIONS.MEMBERSHIP_MANAGE),
  async (req, res) => {
    const auth = req.auth!;
    const { id } = req.params;
    const { role, isActive } = req.body as { role?: Role; isActive?: boolean };

    if (role === undefined && isActive === undefined) {
      return res.status(400).json({ error: "Debes enviar role o isActive" });
    }
    if (role !== undefined && !isRole(role)) {
      return res.status(400).json({ error: "role invalido" });
    }
    if (isActive !== undefined && typeof isActive !== "boolean") {
      return res.status(400).json({ error: "isActive debe ser boolean" });
    }
    if (id === auth.membershipId) {
      return res.status(400).json({ error: "No puedes modificar tu propia membresia desde este modulo" });
    }

    const member = await prisma.membership.findFirst({
      where: { id, tenantId: auth.tenantId },
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
    });

    if (!member) {
      return res.status(404).json({ error: "Miembro no encontrado" });
    }

    const nextRole = role ?? member.role;
    const nextActive = isActive ?? member.isActive;

    if (member.role === "ADMIN" && (!nextActive || nextRole !== "ADMIN")) {
      const activeAdmins = await prisma.membership.count({
        where: { tenantId: auth.tenantId, role: "ADMIN", isActive: true },
      });

      if (activeAdmins <= 1) {
        return res
          .status(400)
          .json({ error: "Debe existir al menos un administrador activo en el tenant" });
      }
    }

    const updated = await prisma.membership.update({
      where: { id: member.id },
      data: {
        role: nextRole,
        isActive: nextActive,
      },
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
    });

    return res.json(updated);
  }
);

export default router;

function normalizeOptional(value: string | undefined): string | null {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as Prisma.PrismaClientKnownRequestError).code === "P2002"
  );
}

function isRole(value: string): value is Role {
  return (
    value === "ADMIN" ||
    value === "PM" ||
    value === "CONSULTOR" ||
    value === "FINANZAS" ||
    value === "CLIENTE" ||
    value === "SPONSOR" ||
    value === "CHANGE_MANAGER"
  );
}
