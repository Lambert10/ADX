import { ApprovalRequest, NotificationType, Prisma, Role } from "@prisma/client";
import { prisma } from "../db/prisma";

export async function dispatchDueNotifications(input?: {
  tenantId?: string;
  membershipId?: string;
}): Promise<{ dispatched: number; at: string }> {
  const now = new Date();
  const pending = await prisma.notification.findMany({
    where: {
      tenantId: input?.tenantId,
      membershipId: input?.membershipId,
      status: "PENDING",
      OR: [{ dueAt: null }, { dueAt: { lte: now } }],
    },
    select: { id: true },
    take: 500,
  });

  const ids = pending.map((item) => item.id);
  if (ids.length > 0) {
    await prisma.notification.updateMany({
      where: { id: { in: ids } },
      data: {
        status: "SENT",
        sentAt: now,
      },
    });
  }

  return { dispatched: ids.length, at: now.toISOString() };
}

export async function generateApprovalReminders(): Promise<number> {
  const now = new Date();
  const horizon = new Date(now.getTime() + 1000 * 60 * 60 * 24);
  const cooldown = new Date(now.getTime() - 1000 * 60 * 60 * 12);

  const approvals = await prisma.approvalRequest.findMany({
    where: {
      status: "PENDING",
      dueAt: { lte: horizon },
    },
    select: {
      id: true,
      title: true,
      tenantId: true,
      projectId: true,
      dueAt: true,
      payload: true,
    },
    take: 500,
  });

  let created = 0;

  for (const approval of approvals) {
    const role = getCurrentStageRole(approval);
    if (!role || !approval.dueAt) {
      continue;
    }

    const reviewers = await prisma.membership.findMany({
      where: {
        tenantId: approval.tenantId,
        isActive: true,
        role,
      },
      select: { id: true },
      take: 100,
    });

    for (const reviewer of reviewers) {
      const message = `Reminder approval ${approval.id}: ${approval.title}`;
      const existing = await prisma.notification.findFirst({
        where: {
          tenantId: approval.tenantId,
          membershipId: reviewer.id,
          type: "REMINDER",
          message,
          createdAt: { gte: cooldown },
        },
        select: { id: true },
      });

      if (existing) {
        continue;
      }

      await prisma.notification.create({
        data: {
          tenantId: approval.tenantId,
          membershipId: reviewer.id,
          projectId: approval.projectId,
          type: NotificationType.REMINDER,
          title: "Recordatorio de aprobacion",
          message,
          dueAt: approval.dueAt,
          payload: {
            approvalId: approval.id,
            stageRole: role,
          } as Prisma.InputJsonValue,
        },
      });
      created += 1;
    }
  }

  return created;
}

function getCurrentStageRole(approval: Pick<ApprovalRequest, "payload">): Role | null {
  const payload = approval.payload as Record<string, unknown> | null;
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const workflow = payload.workflow as
    | { currentStep?: unknown; stages?: Array<{ role?: unknown }> }
    | undefined;
  if (!workflow || typeof workflow.currentStep !== "number" || !Array.isArray(workflow.stages)) {
    return null;
  }

  const stage = workflow.stages[workflow.currentStep];
  if (!stage || typeof stage.role !== "string") {
    return null;
  }

  if (
    stage.role === "ADMIN" ||
    stage.role === "PM" ||
    stage.role === "CONSULTOR" ||
    stage.role === "FINANZAS" ||
    stage.role === "CLIENTE" ||
    stage.role === "SPONSOR" ||
    stage.role === "CHANGE_MANAGER"
  ) {
    return stage.role;
  }

  return null;
}
