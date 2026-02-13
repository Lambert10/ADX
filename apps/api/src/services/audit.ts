import { prisma } from "../db/prisma";

interface AuditInput {
  tenantId: string;
  projectId?: string | null;
  actorMembershipId?: string | null;
  entityType: string;
  entityId: string;
  action: string;
  previousData?: unknown;
  newData?: unknown;
  metadata?: unknown;
}

export async function writeAuditLog(input: AuditInput): Promise<void> {
  await prisma.auditLog.create({
    data: {
      tenantId: input.tenantId,
      projectId: input.projectId ?? null,
      actorMembershipId: input.actorMembershipId ?? null,
      entityType: input.entityType,
      entityId: input.entityId,
      action: input.action,
      previousData: input.previousData as object | undefined,
      newData: input.newData as object | undefined,
      metadata: input.metadata as object | undefined,
    },
  });
}
