import { Role } from "@prisma/client";
import { prisma } from "../db/prisma";

const TENANT_WIDE_PROJECT_ROLES = new Set<Role>([
  "ADMIN",
  "PM",
  "FINANZAS",
  "CHANGE_MANAGER",
]);

export async function canAccessProject(
  tenantId: string,
  projectId: string,
  membershipId: string,
  role: Role
): Promise<boolean> {
  if (TENANT_WIDE_PROJECT_ROLES.has(role)) {
    const project = await prisma.project.findFirst({
      where: { id: projectId, tenantId },
      select: { id: true },
    });
    return Boolean(project);
  }

  const projectMember = await prisma.projectMember.findFirst({
    where: { projectId, membershipId, project: { tenantId } },
    select: { id: true },
  });

  return Boolean(projectMember);
}
