import { Router } from "express";
import { prisma } from "../db/prisma";
import { requireAuth } from "../middlewares/requireAuth";
import { requirePermission } from "../middlewares/requirePermission";
import { PERMISSIONS } from "../auth/permissions";
import { canAccessProject } from "../services/projects";

const router = Router();

router.get("/", requireAuth, requirePermission(PERMISSIONS.AUDIT_VIEW), async (req, res) => {
  const auth = req.auth!;
  const { projectId, entityType, action, createdFrom, createdTo } = req.query as {
    projectId?: string;
    entityType?: string;
    action?: string;
    createdFrom?: string;
    createdTo?: string;
  };

  if (projectId) {
    const allowed = await canAccessProject(auth.tenantId, projectId, auth.membershipId, auth.role);
    if (!allowed) {
      return res.status(404).json({ error: "Proyecto no encontrado" });
    }
  }

  const createdFromDate =
    createdFrom && !Number.isNaN(new Date(createdFrom).getTime()) ? new Date(createdFrom) : undefined;
  const createdToDate =
    createdTo && !Number.isNaN(new Date(createdTo).getTime()) ? new Date(createdTo) : undefined;

  const logs = await prisma.auditLog.findMany({
    where: {
      tenantId: auth.tenantId,
      projectId: projectId ?? undefined,
      entityType: entityType ?? undefined,
      action: action?.trim() ? { contains: action.trim(), mode: "insensitive" } : undefined,
      createdAt:
        createdFromDate || createdToDate
          ? {
              gte: createdFromDate,
              lte: createdToDate,
            }
          : undefined,
    },
    include: {
      actor: {
        select: {
          id: true,
          role: true,
          user: { select: { id: true, email: true, name: true } },
        },
      },
      project: {
        select: {
          id: true,
          name: true,
          code: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 300,
  });

  return res.json(logs);
});

export default router;
