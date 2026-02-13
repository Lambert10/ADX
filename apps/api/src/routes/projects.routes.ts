import { Router } from "express";
import { Prisma, ProjectStatus, Role } from "@prisma/client";
import { prisma } from "../db/prisma";
import { requireAuth } from "../middlewares/requireAuth";
import { requirePermission } from "../middlewares/requirePermission";
import { PERMISSIONS } from "../auth/permissions";
import { writeAuditLog } from "../services/audit";
import { canAccessProject } from "../services/projects";

const router = Router();

const TENANT_WIDE_PROJECT_ROLES = new Set<Role>([
  "ADMIN",
  "PM",
  "FINANZAS",
  "CHANGE_MANAGER",
]);

router.get("/", requireAuth, requirePermission(PERMISSIONS.PROJECT_VIEW), async (req, res) => {
  try {
    const auth = req.auth!;
    const where = TENANT_WIDE_PROJECT_ROLES.has(auth.role)
      ? { tenantId: auth.tenantId }
      : {
          tenantId: auth.tenantId,
          members: {
            some: { membershipId: auth.membershipId },
          },
        };

    const projects = await prisma.project.findMany({
      where,
      include: {
        client: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return res.json(projects);
  } catch {
    return res.status(500).json({ error: "Error obteniendo proyectos" });
  }
});

router.get("/:id", requireAuth, requirePermission(PERMISSIONS.PROJECT_VIEW), async (req, res) => {
  try {
    const auth = req.auth!;
    const { id } = req.params;

    const allowed = await canAccessProject(auth.tenantId, id, auth.membershipId, auth.role);
    if (!allowed) {
      return res.status(404).json({ error: "Proyecto no encontrado" });
    }

    const project = await prisma.project.findFirst({
      where: { id, tenantId: auth.tenantId },
      include: {
        client: true,
        members: {
          include: {
            membership: {
              select: {
                id: true,
                role: true,
                user: { select: { id: true, name: true, email: true } },
              },
            },
          },
        },
      },
    });

    if (!project) {
      return res.status(404).json({ error: "Proyecto no encontrado" });
    }

    await writeAuditLog({
      tenantId: auth.tenantId,
      projectId: project.id,
      actorMembershipId: auth.membershipId,
      entityType: "Project",
      entityId: project.id,
      action: "project.read",
    });

    return res.json(project);
  } catch {
    return res.status(500).json({ error: "Error obteniendo proyecto" });
  }
});

router.post("/", requireAuth, requirePermission(PERMISSIONS.PROJECT_CREATE), async (req, res) => {
  try {
    const auth = req.auth!;
    const { name, description, clientId, code, status } = req.body as {
      name?: string;
      description?: string;
      clientId?: string;
      code?: string;
      status?: ProjectStatus;
    };

    if (!name || !name.trim()) {
      return res.status(400).json({ error: "name es requerido" });
    }

    if (clientId) {
      const client = await prisma.clientAccount.findFirst({
        where: { id: clientId, tenantId: auth.tenantId },
        select: { id: true },
      });
      if (!client) {
        return res.status(400).json({ error: "clientId invalido para el tenant actual" });
      }
    }

    if (
      status !== undefined &&
      status !== "DRAFT" &&
      status !== "ACTIVE" &&
      status !== "ON_HOLD" &&
      status !== "COMPLETED" &&
      status !== "CANCELLED"
    ) {
      return res.status(400).json({ error: "status invalido" });
    }

    const project = await prisma.project.create({
      data: {
        tenantId: auth.tenantId,
        clientId: clientId ?? null,
        createdById: auth.membershipId,
        name: name.trim(),
        code: code?.trim() || null,
        description: description?.trim() || null,
        status: status ?? "ACTIVE",
        members: {
          create: {
            membershipId: auth.membershipId,
          },
        },
      },
    });

    await writeAuditLog({
      tenantId: auth.tenantId,
      projectId: project.id,
      actorMembershipId: auth.membershipId,
      entityType: "Project",
      entityId: project.id,
      action: "project.create",
      newData: project,
    });

    return res.status(201).json(project);
  } catch (error: unknown) {
    if (isUniqueConstraintError(error)) {
      return res.status(409).json({ error: "Ya existe un proyecto con ese codigo en este tenant" });
    }
    return res.status(500).json({ error: "Error creando proyecto" });
  }
});

export default router;

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as Prisma.PrismaClientKnownRequestError).code === "P2002"
  );
}
