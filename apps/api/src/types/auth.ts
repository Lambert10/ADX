import { Role } from "@prisma/client";

export interface RequestAuthContext {
  userId: string;
  email: string;
  tenantId: string;
  membershipId: string;
  role: Role;
}
