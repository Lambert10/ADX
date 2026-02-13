import { promises as fs } from "node:fs";
import path from "node:path";
import { Router } from "express";
import { ApprovalStatus, ApprovalType, Prisma, Role } from "@prisma/client";
import { prisma } from "../db/prisma";
import { PERMISSIONS } from "../auth/permissions";
import { requireAuth } from "../middlewares/requireAuth";
import { requireAnyPermission, requirePermission } from "../middlewares/requirePermission";
import { writeAuditLog } from "../services/audit";
import { canAccessProject } from "../services/projects";
import { resolveStorageAbsolutePath, saveBase64File } from "../services/storage";

const router = Router();

const TENANT_WIDE_PROJECT_ROLES = new Set<Role>([
  "ADMIN",
  "PM",
  "FINANZAS",
  "CHANGE_MANAGER",
]);

type WorkflowStageStatus = "PENDING" | "APPROVED" | "REJECTED";

interface WorkflowStage {
  order: number;
  role: Role;
  status: WorkflowStageStatus;
  reviewedById: string | null;
  decidedAt: string | null;
  note: string | null;
}

interface ApprovalWorkflow {
  currentStep: number;
  stages: WorkflowStage[];
}

router.get(
  "/",
  requireAuth,
  requireAnyPermission([PERMISSIONS.APPROVAL_REQUEST, PERMISSIONS.APPROVAL_REVIEW]),
  async (req, res) => {
    const auth = req.auth!;
    const { status, type, projectId } = req.query as {
      status?: ApprovalStatus;
      type?: ApprovalType;
      projectId?: string;
    };

    if (projectId) {
      const allowed = await canAccessProject(auth.tenantId, projectId, auth.membershipId, auth.role);
      if (!allowed) {
        return res.status(404).json({ error: "Proyecto no encontrado" });
      }
    }

    const where = TENANT_WIDE_PROJECT_ROLES.has(auth.role)
      ? {
          tenantId: auth.tenantId,
          status: status ?? undefined,
          type: type ?? undefined,
          projectId: projectId ?? undefined,
        }
      : {
          tenantId: auth.tenantId,
          status: status ?? undefined,
          type: type ?? undefined,
          projectId: projectId ?? undefined,
          OR: [
            { requestedById: auth.membershipId },
            {
              project: {
                members: {
                  some: { membershipId: auth.membershipId },
                },
              },
            },
          ],
        };

    const approvals = await prisma.approvalRequest.findMany({
      where,
      include: {
        project: { select: { id: true, name: true } },
        requestedBy: {
          select: {
            id: true,
            role: true,
            user: { select: { id: true, name: true, email: true } },
          },
        },
        reviewedBy: {
          select: {
            id: true,
            role: true,
            user: { select: { id: true, name: true, email: true } },
          },
        },
      },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    });

    return res.json(approvals);
  }
);

router.post("/", requireAuth, requirePermission(PERMISSIONS.APPROVAL_REQUEST), async (req, res) => {
  const auth = req.auth!;
  const {
    projectId,
    type,
    title,
    description,
    amount,
    hours,
    dueAt,
    evidenceUrl,
    payload,
    evidenceFileName,
    evidenceFileBase64,
  } = req.body as {
    projectId?: string;
    type?: ApprovalType;
    title?: string;
    description?: string;
    amount?: number;
    hours?: number;
    dueAt?: string;
    evidenceUrl?: string;
    payload?: unknown;
    evidenceFileName?: string;
    evidenceFileBase64?: string;
  };

  if (!projectId || !type || !title?.trim()) {
    return res.status(400).json({ error: "projectId, type y title son requeridos" });
  }

  const allowed = await canAccessProject(auth.tenantId, projectId, auth.membershipId, auth.role);
  if (!allowed) {
    return res.status(404).json({ error: "Proyecto no encontrado" });
  }

  const workflow = buildApprovalWorkflow(type, amount, hours);
  const incomingPayload = toRecord(payload);
  incomingPayload.workflow = workflow;

  let finalEvidenceUrl = evidenceUrl?.trim() || null;
  if (evidenceFileBase64 && evidenceFileName?.trim()) {
    const savedEvidence = await saveBase64File({
      tenantId: auth.tenantId,
      projectId,
      folder: "approval-evidence",
      fileName: evidenceFileName.trim(),
      base64Content: evidenceFileBase64,
    });
    finalEvidenceUrl = savedEvidence.relativePath;
    incomingPayload.evidence = {
      fileName: evidenceFileName.trim(),
      fileSize: savedEvidence.size,
      path: savedEvidence.relativePath,
    };
  }

  const approval = await prisma.approvalRequest.create({
    data: {
      tenantId: auth.tenantId,
      projectId,
      requestedById: auth.membershipId,
      type,
      title: title.trim(),
      description: description?.trim() || null,
      amount: amount ?? null,
      hours: hours ?? null,
      dueAt: dueAt ? new Date(dueAt) : null,
      evidenceUrl: finalEvidenceUrl,
      payload: incomingPayload as Prisma.InputJsonValue,
    },
  });

  const firstStageRole = workflow.stages[workflow.currentStep]?.role;
  if (firstStageRole) {
    await notifyRoleForApproval(auth.tenantId, projectId, firstStageRole, approval.id, approval.title, approval.dueAt);
  }

  await writeAuditLog({
    tenantId: auth.tenantId,
    projectId,
    actorMembershipId: auth.membershipId,
    entityType: "ApprovalRequest",
    entityId: approval.id,
    action: "approval.create",
    newData: approval,
  });

  return res.status(201).json(approval);
});

router.patch(
  "/:id/review",
  requireAuth,
  requirePermission(PERMISSIONS.APPROVAL_REVIEW),
  async (req, res) => {
    const auth = req.auth!;
    const { id } = req.params;
    const { decision, note } = req.body as { decision?: "APPROVE" | "REJECT"; note?: string };

    if (!decision || (decision !== "APPROVE" && decision !== "REJECT")) {
      return res.status(400).json({ error: "decision debe ser APPROVE o REJECT" });
    }

    const approval = await prisma.approvalRequest.findFirst({
      where: { id, tenantId: auth.tenantId },
    });

    if (!approval) {
      return res.status(404).json({ error: "Solicitud de aprobacion no encontrada" });
    }

    if (approval.status !== "PENDING") {
      return res.status(409).json({ error: "La solicitud ya fue procesada" });
    }

    const existingPayload = toRecord(approval.payload);
    const workflow = getWorkflow(existingPayload, approval.type, approval.amount, approval.hours);
    const currentStage = workflow.stages[workflow.currentStep];

    if (!currentStage) {
      return res.status(500).json({ error: "Workflow invalido para esta solicitud" });
    }

    if (auth.role !== "ADMIN" && auth.role !== currentStage.role) {
      return res.status(403).json({
        error: `La etapa actual requiere rol ${currentStage.role}`,
      });
    }

    currentStage.note = note ?? null;
    currentStage.reviewedById = auth.membershipId;
    currentStage.decidedAt = new Date().toISOString();

    let nextStatus: ApprovalStatus = ApprovalStatus.PENDING;
    let finalized = false;

    if (decision === "REJECT") {
      currentStage.status = "REJECTED";
      nextStatus = ApprovalStatus.REJECTED;
      finalized = true;
    } else {
      currentStage.status = "APPROVED";
      if (workflow.currentStep < workflow.stages.length - 1) {
        workflow.currentStep += 1;
      } else {
        nextStatus = ApprovalStatus.APPROVED;
        finalized = true;
      }
    }

    const history = Array.isArray(existingPayload.reviewHistory)
      ? (existingPayload.reviewHistory as Array<Record<string, unknown>>)
      : [];
    history.push({
      decision,
      stage: currentStage.order,
      role: currentStage.role,
      byMembershipId: auth.membershipId,
      at: currentStage.decidedAt,
      note: note ?? null,
    });

    existingPayload.workflow = workflow;
    existingPayload.reviewHistory = history;

    const updated = await prisma.approvalRequest.update({
      where: { id: approval.id },
      data: {
        status: nextStatus,
        reviewedById: finalized ? auth.membershipId : null,
        decidedAt: finalized ? new Date() : null,
        payload: existingPayload as Prisma.InputJsonValue,
      },
    });

    if (!finalized) {
      const nextRole = workflow.stages[workflow.currentStep]?.role;
      if (nextRole) {
        await notifyRoleForApproval(
          auth.tenantId,
          approval.projectId,
          nextRole,
          approval.id,
          approval.title,
          approval.dueAt
        );
      }
    }

    await prisma.notification.create({
      data: {
        tenantId: auth.tenantId,
        membershipId: approval.requestedById,
        projectId: approval.projectId,
        type: "SYSTEM",
        title: finalized
          ? `Solicitud ${nextStatus === "APPROVED" ? "aprobada" : "rechazada"}`
          : "Solicitud avanzó de etapa",
        message: approval.title,
      },
    });

    await writeAuditLog({
      tenantId: auth.tenantId,
      projectId: approval.projectId,
      actorMembershipId: auth.membershipId,
      entityType: "ApprovalRequest",
      entityId: approval.id,
      action: "approval.review",
      previousData: approval,
      newData: updated,
      metadata: { decision, note: note ?? null, stage: currentStage.order },
    });

    return res.json(updated);
  }
);

router.post(
  "/:id/evidence",
  requireAuth,
  requireAnyPermission([PERMISSIONS.APPROVAL_REQUEST, PERMISSIONS.APPROVAL_REVIEW]),
  async (req, res) => {
    const auth = req.auth!;
    const { id } = req.params;
    const { fileName, fileBase64 } = req.body as {
      fileName?: string;
      fileBase64?: string;
    };

    if (!fileName?.trim() || !fileBase64) {
      return res.status(400).json({ error: "fileName y fileBase64 son requeridos" });
    }

    const approval = await prisma.approvalRequest.findFirst({
      where: { id, tenantId: auth.tenantId },
    });

    if (!approval) {
      return res.status(404).json({ error: "Solicitud de aprobacion no encontrada" });
    }

    const allowed = await canAccessProject(auth.tenantId, approval.projectId, auth.membershipId, auth.role);
    if (!allowed) {
      return res.status(403).json({ error: "No tienes acceso al proyecto de esta solicitud" });
    }

    const saved = await saveBase64File({
      tenantId: auth.tenantId,
      projectId: approval.projectId,
      folder: "approval-evidence",
      fileName: fileName.trim(),
      base64Content: fileBase64,
    });

    const payload = toRecord(approval.payload);
    payload.evidence = {
      fileName: fileName.trim(),
      fileSize: saved.size,
      path: saved.relativePath,
      uploadedByMembershipId: auth.membershipId,
      uploadedAt: new Date().toISOString(),
    };

    const updated = await prisma.approvalRequest.update({
      where: { id: approval.id },
      data: {
        evidenceUrl: saved.relativePath,
        payload: payload as Prisma.InputJsonValue,
      },
    });

    await writeAuditLog({
      tenantId: auth.tenantId,
      projectId: approval.projectId,
      actorMembershipId: auth.membershipId,
      entityType: "ApprovalRequest",
      entityId: approval.id,
      action: "approval.evidence.upload",
      previousData: approval,
      newData: updated,
    });

    return res.json(updated);
  }
);

router.get(
  "/:id/evidence/file",
  requireAuth,
  requireAnyPermission([PERMISSIONS.APPROVAL_REQUEST, PERMISSIONS.APPROVAL_REVIEW]),
  async (req, res) => {
    const auth = req.auth!;
    const approval = await prisma.approvalRequest.findFirst({
      where: { id: req.params.id, tenantId: auth.tenantId },
      select: {
        id: true,
        title: true,
        projectId: true,
        evidenceUrl: true,
        payload: true,
      },
    });

    if (!approval) {
      return res.status(404).json({ error: "Solicitud de aprobacion no encontrada" });
    }

    const allowed = await canAccessProject(auth.tenantId, approval.projectId, auth.membershipId, auth.role);
    if (!allowed) {
      return res.status(403).json({ error: "No tienes acceso al proyecto de esta solicitud" });
    }

    if (!approval.evidenceUrl) {
      return res.status(404).json({ error: "La solicitud no tiene evidencia adjunta" });
    }

    if (approval.evidenceUrl.startsWith("http://") || approval.evidenceUrl.startsWith("https://")) {
      return res.redirect(approval.evidenceUrl);
    }
    if (approval.evidenceUrl.startsWith("s3://")) {
      return res.status(400).json({ error: "Evidencia almacenada externamente sin URL publica" });
    }

    const absolutePath = resolveStorageAbsolutePath(approval.evidenceUrl);
    try {
      await fs.access(absolutePath);
    } catch {
      return res.status(404).json({ error: "Archivo de evidencia no disponible" });
    }

    const payload = approval.payload as Record<string, unknown> | null;
    const evidence = (payload?.evidence as Record<string, unknown> | undefined) ?? undefined;
    const fileNameValue = evidence?.fileName;
    const fileName =
      typeof fileNameValue === "string" && fileNameValue.trim()
        ? fileNameValue
        : `${approval.title}-evidence${path.extname(absolutePath)}`;

    return res.download(absolutePath, fileName);
  }
);

function buildApprovalWorkflow(
  type: ApprovalType,
  amount: number | undefined,
  hours: number | undefined
): ApprovalWorkflow {
  const amountValue = Number(amount ?? 0);
  const hourValue = Number(hours ?? 0);

  let roles: Role[] = ["PM"];

  if (type === "INVOICE") {
    if (amountValue >= 20000) roles = ["PM", "FINANZAS", "SPONSOR"];
    else if (amountValue >= 5000) roles = ["PM", "FINANZAS"];
  } else if (type === "EXPENSE") {
    if (amountValue >= 5000) roles = ["PM", "FINANZAS"];
  } else if (type === "SCOPE_CHANGE") {
    if (amountValue >= 10000) roles = ["PM", "CHANGE_MANAGER", "SPONSOR"];
    else roles = ["PM", "CHANGE_MANAGER"];
  } else if (type === "HOURS") {
    if (hourValue >= 80 || amountValue >= 2000) roles = ["PM", "FINANZAS"];
  }

  const uniqueRoles = roles.filter((role, index) => roles.indexOf(role) === index);
  return {
    currentStep: 0,
    stages: uniqueRoles.map((role, index) => ({
      order: index + 1,
      role,
      status: "PENDING",
      reviewedById: null,
      decidedAt: null,
      note: null,
    })),
  };
}

function getWorkflow(
  payload: Record<string, unknown>,
  type: ApprovalType,
  amount: unknown,
  hours: unknown
): ApprovalWorkflow {
  const workflow = payload.workflow as ApprovalWorkflow | undefined;
  if (
    workflow &&
    typeof workflow.currentStep === "number" &&
    Array.isArray(workflow.stages) &&
    workflow.stages.length > 0
  ) {
    return workflow;
  }
  return buildApprovalWorkflow(
    type,
    toNumber(amount),
    toNumber(hours)
  );
}

function toRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? ({ ...(value as Record<string, unknown>) } as Record<string, unknown>)
    : {};
}

function toNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  if (value && typeof value === "object" && "toString" in value) {
    const parsed = Number((value as { toString: () => string }).toString());
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

async function notifyRoleForApproval(
  tenantId: string,
  projectId: string,
  role: Role,
  approvalId: string,
  title: string,
  dueAt: Date | null
): Promise<void> {
  const reviewers = await prisma.membership.findMany({
    where: {
      tenantId,
      isActive: true,
      role,
    },
    select: { id: true },
  });

  if (reviewers.length === 0) {
    return;
  }

  await prisma.notification.createMany({
    data: reviewers.map((reviewer) => ({
      tenantId,
      membershipId: reviewer.id,
      projectId,
      type: "APPROVAL_PENDING",
      title: `Pendiente etapa ${role}`,
      message: `${title} (${approvalId})`,
      dueAt,
      payload: {
        approvalId,
        stageRole: role,
      },
    })),
  });
}

export default router;
