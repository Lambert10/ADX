import type { Request, Response, NextFunction } from "express";
import { prisma } from "../db/prisma";
import { verifyToken } from "../config/jwt";

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;

    if (!token) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const payload = verifyToken(token);
    const membership = await prisma.membership.findUnique({
      where: { id: payload.membershipId },
      select: { id: true, userId: true, tenantId: true, role: true, isActive: true },
    });

    if (
      !membership ||
      !membership.isActive ||
      membership.userId !== payload.userId ||
      membership.tenantId !== payload.tenantId ||
      membership.role !== payload.role
    ) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    req.auth = payload;
    return next();
  } catch {
    return res.status(401).json({ error: "Unauthorized" });
  }
}
