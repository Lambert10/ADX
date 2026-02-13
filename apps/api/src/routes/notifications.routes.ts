import { Router } from "express";
import { NotificationStatus } from "@prisma/client";
import { PERMISSIONS } from "../auth/permissions";
import { prisma } from "../db/prisma";
import { requireAuth } from "../middlewares/requireAuth";
import { requirePermission } from "../middlewares/requirePermission";
import { writeAuditLog } from "../services/audit";
import { dispatchDueNotifications } from "../services/notifications";

const router = Router();

router.get("/", requireAuth, requirePermission(PERMISSIONS.NOTIFICATION_VIEW), async (req, res) => {
  const auth = req.auth!;
  const { status } = req.query as { status?: NotificationStatus };

  const notifications = await prisma.notification.findMany({
    where: {
      tenantId: auth.tenantId,
      membershipId: auth.membershipId,
      status: status ?? undefined,
    },
    orderBy: [{ status: "asc" }, { dueAt: "asc" }, { createdAt: "desc" }],
    take: 200,
  });

  return res.json(notifications);
});

router.get("/summary", requireAuth, requirePermission(PERMISSIONS.NOTIFICATION_VIEW), async (req, res) => {
  const auth = req.auth!;
  const [pending, sent, read] = await Promise.all([
    prisma.notification.count({
      where: { tenantId: auth.tenantId, membershipId: auth.membershipId, status: "PENDING" },
    }),
    prisma.notification.count({
      where: { tenantId: auth.tenantId, membershipId: auth.membershipId, status: "SENT" },
    }),
    prisma.notification.count({
      where: { tenantId: auth.tenantId, membershipId: auth.membershipId, status: "READ" },
    }),
  ]);

  return res.json({ pending, sent, read, total: pending + sent + read });
});

router.patch("/:id/read", requireAuth, requirePermission(PERMISSIONS.NOTIFICATION_VIEW), async (req, res) => {
  const auth = req.auth!;
  const { id } = req.params;

  const existing = await prisma.notification.findFirst({
    where: {
      id,
      tenantId: auth.tenantId,
      membershipId: auth.membershipId,
    },
  });

  if (!existing) {
    return res.status(404).json({ error: "Notificacion no encontrada" });
  }

  const notification = await prisma.notification.update({
    where: { id },
    data: {
      status: "READ",
      readAt: new Date(),
    },
  });

  await writeAuditLog({
    tenantId: auth.tenantId,
    projectId: existing.projectId,
    actorMembershipId: auth.membershipId,
    entityType: "Notification",
    entityId: notification.id,
    action: "notification.read",
    previousData: existing,
    newData: notification,
  });

  return res.json(notification);
});

router.patch(
  "/read-all",
  requireAuth,
  requirePermission(PERMISSIONS.NOTIFICATION_VIEW),
  async (req, res) => {
    const auth = req.auth!;
    const now = new Date();

    const result = await prisma.notification.updateMany({
      where: {
        tenantId: auth.tenantId,
        membershipId: auth.membershipId,
        status: { in: ["PENDING", "SENT"] },
      },
      data: {
        status: "READ",
        readAt: now,
      },
    });

    return res.json({ updated: result.count, at: now.toISOString() });
  }
);

router.post("/dispatch", requireAuth, requirePermission(PERMISSIONS.NOTIFICATION_VIEW), async (req, res) => {
  const auth = req.auth!;
  const result = await dispatchDueNotifications({
    tenantId: auth.tenantId,
    membershipId: auth.membershipId,
  });
  return res.json(result);
});

export default router;
