import { Router } from "express";
import bcrypt from "bcrypt";
import { prisma } from "../db/prisma";
import { generateToken } from "../config/jwt";
import { permissionsForRole } from "../auth/permissions";
import { requireAuth } from "../middlewares/requireAuth";

const router = Router();

router.post("/login", async (req, res) => {
  const { email, password, tenantId } = req.body as {
    email?: string;
    password?: string;
    tenantId?: string;
  };

  if (!email || !password) {
    return res.status(400).json({ error: "Email y password requeridos" });
  }

  const user = await prisma.user.findUnique({
    where: { email },
    include: {
      memberships: {
        where: { isActive: true },
        include: {
          tenant: {
            select: { id: true, name: true, slug: true },
          },
        },
      },
    },
  });

  if (!user) {
    return res.status(401).json({ error: "Credenciales invalidas" });
  }

  const isHash = user.password.startsWith("$2");

  let valid = false;
  if (isHash) {
    valid = await bcrypt.compare(password, user.password);
  } else {
    valid = password === user.password;
    if (valid) {
      const hashed = await bcrypt.hash(password, 10);
      await prisma.user.update({
        where: { id: user.id },
        data: { password: hashed },
      });
    }
  }

  if (!valid) {
    return res.status(401).json({ error: "Credenciales invalidas" });
  }

  const selectedMembership =
    (tenantId ? user.memberships.find((membership) => membership.tenantId === tenantId) : null) ??
    user.memberships[0];

  if (!selectedMembership) {
    return res.status(403).json({ error: "El usuario no tiene una membresia activa" });
  }

  const token = generateToken({
    userId: user.id,
    email: user.email,
    tenantId: selectedMembership.tenantId,
    membershipId: selectedMembership.id,
    role: selectedMembership.role,
  });

  return res.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: selectedMembership.role,
      tenant: selectedMembership.tenant,
      memberships: user.memberships.map((membership) => ({
        id: membership.id,
        role: membership.role,
        tenant: membership.tenant,
      })),
      permissions: permissionsForRole(selectedMembership.role),
    },
  });
});

router.get("/me", requireAuth, async (req, res) => {
  const membership = await prisma.membership.findUnique({
    where: { id: req.auth!.membershipId },
    include: {
      tenant: { select: { id: true, name: true, slug: true } },
      user: { select: { id: true, email: true, name: true } },
    },
  });

  if (!membership || !membership.isActive) {
    return res.status(404).json({ error: "Membresia no encontrada" });
  }

  return res.json({
    user: membership.user,
    tenant: membership.tenant,
    membership: {
      id: membership.id,
      role: membership.role,
    },
    permissions: permissionsForRole(membership.role),
  });
});

router.post("/switch-tenant", requireAuth, async (req, res) => {
  const { tenantId } = req.body as { tenantId?: string };
  if (!tenantId) {
    return res.status(400).json({ error: "tenantId es requerido" });
  }

  const membership = await prisma.membership.findFirst({
    where: {
      tenantId,
      userId: req.auth!.userId,
      isActive: true,
    },
    include: {
      tenant: { select: { id: true, name: true, slug: true } },
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          memberships: {
            where: { isActive: true },
            include: {
              tenant: { select: { id: true, name: true, slug: true } },
            },
          },
        },
      },
    },
  });

  if (!membership) {
    return res.status(403).json({ error: "Sin acceso al tenant solicitado" });
  }

  const token = generateToken({
    userId: membership.user.id,
    email: membership.user.email,
    tenantId: membership.tenantId,
    membershipId: membership.id,
    role: membership.role,
  });

  return res.json({
    token,
    user: {
      id: membership.user.id,
      email: membership.user.email,
      name: membership.user.name,
      role: membership.role,
      tenant: membership.tenant,
      memberships: membership.user.memberships.map((item) => ({
        id: item.id,
        role: item.role,
        tenant: item.tenant,
      })),
      permissions: permissionsForRole(membership.role),
    },
  });
});

export default router;
