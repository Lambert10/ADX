import type { NextFunction, Request, Response } from "express";
import { hasPermission, type Permission } from "../auth/permissions";

export function requirePermission(permission: Permission) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    if (!hasPermission(req.auth.role, permission)) {
      return res.status(403).json({ error: "Forbidden" });
    }

    return next();
  };
}

export function requireAnyPermission(permissions: Permission[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const allowed = permissions.some((permission) => hasPermission(req.auth!.role, permission));
    if (!allowed) {
      return res.status(403).json({ error: "Forbidden" });
    }

    return next();
  };
}
