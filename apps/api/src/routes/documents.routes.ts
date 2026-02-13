import { promises as fs } from "node:fs";
import path from "node:path";
import { Router } from "express";
import { DocumentKind, Prisma } from "@prisma/client";
import { prisma } from "../db/prisma";
import { PERMISSIONS } from "../auth/permissions";
import { requireAuth } from "../middlewares/requireAuth";
import { requirePermission } from "../middlewares/requirePermission";
import { writeAuditLog } from "../services/audit";
import { canAccessProject } from "../services/projects";
import { resolveStorageAbsolutePath, saveBase64File } from "../services/storage";

const router = Router();

router.get(
  "/templates",
  requireAuth,
  requirePermission(PERMISSIONS.DOCUMENT_VIEW),
  async (req, res) => {
    const templates = await prisma.documentTemplate.findMany({
      where: { tenantId: req.auth!.tenantId },
      orderBy: [{ kind: "asc" }, { name: "asc" }],
    });

    return res.json(templates);
  }
);

router.post(
  "/templates",
  requireAuth,
  requirePermission(PERMISSIONS.TEMPLATE_MANAGE),
  async (req, res) => {
    const { name, kind, body } = req.body as {
      name?: string;
      kind?: DocumentKind;
      body?: unknown;
    };

    if (!name?.trim() || !kind) {
      return res.status(400).json({ error: "name y kind son requeridos" });
    }

    const template = await prisma.documentTemplate.create({
      data: {
        tenantId: req.auth!.tenantId,
        createdById: req.auth!.membershipId,
        name: name.trim(),
        kind,
        body: body as object | undefined,
      },
    });

    await writeAuditLog({
      tenantId: req.auth!.tenantId,
      actorMembershipId: req.auth!.membershipId,
      entityType: "DocumentTemplate",
      entityId: template.id,
      action: "template.create",
      newData: template,
    });

    return res.status(201).json(template);
  }
);

router.get(
  "/project/:projectId",
  requireAuth,
  requirePermission(PERMISSIONS.DOCUMENT_VIEW),
  async (req, res) => {
    const { projectId } = req.params;
    const auth = req.auth!;

    const allowed = await canAccessProject(auth.tenantId, projectId, auth.membershipId, auth.role);
    if (!allowed) {
      return res.status(404).json({ error: "Proyecto no encontrado" });
    }

    const documents = await prisma.document.findMany({
      where: { tenantId: auth.tenantId, projectId },
      include: {
        template: true,
      },
      orderBy: [{ kind: "asc" }, { createdAt: "desc" }],
    });

    return res.json(documents);
  }
);

router.post(
  "/project/:projectId",
  requireAuth,
  requirePermission(PERMISSIONS.DOCUMENT_MANAGE),
  async (req, res) => {
    const { projectId } = req.params;
    const auth = req.auth!;
    const { name, kind, storagePath, templateId, metadata, fileBase64, fileName } = req.body as {
      name?: string;
      kind?: DocumentKind;
      storagePath?: string;
      templateId?: string;
      metadata?: unknown;
      fileBase64?: string;
      fileName?: string;
    };

    if (!name?.trim() || !kind) {
      return res.status(400).json({ error: "name y kind son requeridos" });
    }

    if (!storagePath?.trim() && (!fileBase64 || !fileName?.trim())) {
      return res
        .status(400)
        .json({ error: "Debes enviar storagePath o fileBase64 + fileName" });
    }

    const allowed = await canAccessProject(auth.tenantId, projectId, auth.membershipId, auth.role);
    if (!allowed) {
      return res.status(404).json({ error: "Proyecto no encontrado" });
    }

    if (templateId) {
      const template = await prisma.documentTemplate.findFirst({
        where: { id: templateId, tenantId: auth.tenantId },
        select: { id: true },
      });
      if (!template) {
        return res.status(400).json({ error: "templateId invalido para el tenant actual" });
      }
    }

    let finalStoragePath = storagePath?.trim() ?? "";
    const nextMetadata = (metadata as Record<string, unknown> | undefined) ?? {};

    if (fileBase64 && fileName?.trim()) {
      const saved = await saveBase64File({
        tenantId: auth.tenantId,
        projectId,
        folder: "documents",
        fileName: fileName.trim(),
        base64Content: fileBase64,
      });
      finalStoragePath = saved.relativePath;
      nextMetadata.fileSize = saved.size;
      nextMetadata.originalFileName = fileName.trim();
    }

    const previous = await prisma.document.findFirst({
      where: { tenantId: auth.tenantId, projectId, name: name.trim() },
      orderBy: { version: "desc" },
      select: { version: true },
    });

    const document = await prisma.document.create({
      data: {
        tenantId: auth.tenantId,
        projectId,
        templateId: templateId ?? null,
        uploadedById: auth.membershipId,
        name: name.trim(),
        kind,
        storagePath: finalStoragePath,
        metadata: nextMetadata as Prisma.InputJsonValue,
        version: (previous?.version ?? 0) + 1,
      },
    });

    await writeAuditLog({
      tenantId: auth.tenantId,
      projectId,
      actorMembershipId: auth.membershipId,
      entityType: "Document",
      entityId: document.id,
      action: "document.upload",
      newData: document,
    });

    return res.status(201).json(document);
  }
);

router.patch(
  "/:id",
  requireAuth,
  requirePermission(PERMISSIONS.DOCUMENT_MANAGE),
  async (req, res) => {
    const auth = req.auth!;
    const { id } = req.params;
    const { name, kind, templateId } = req.body as {
      name?: string;
      kind?: DocumentKind;
      templateId?: string | null;
    };

    if (name === undefined && kind === undefined && templateId === undefined) {
      return res.status(400).json({ error: "Debes enviar name, kind o templateId" });
    }
    if (name !== undefined && !name.trim()) {
      return res.status(400).json({ error: "name no puede estar vacio" });
    }
    if (kind !== undefined && !isDocumentKind(kind)) {
      return res.status(400).json({ error: "kind invalido" });
    }

    const existing = await prisma.document.findFirst({
      where: { id, tenantId: auth.tenantId },
      include: {
        template: true,
      },
    });

    if (!existing) {
      return res.status(404).json({ error: "Documento no encontrado" });
    }

    const allowed = await canAccessProject(auth.tenantId, existing.projectId, auth.membershipId, auth.role);
    if (!allowed) {
      return res.status(404).json({ error: "Proyecto no encontrado" });
    }

    let nextTemplateId: string | null | undefined = undefined;
    if (templateId !== undefined) {
      if (templateId === null || templateId === "") {
        nextTemplateId = null;
      } else {
        const template = await prisma.documentTemplate.findFirst({
          where: { id: templateId, tenantId: auth.tenantId },
          select: { id: true },
        });
        if (!template) {
          return res.status(400).json({ error: "templateId invalido para el tenant actual" });
        }
        nextTemplateId = template.id;
      }
    }

    const updated = await prisma.document.update({
      where: { id: existing.id },
      data: {
        name: name !== undefined ? name.trim() : undefined,
        kind: kind ?? undefined,
        templateId: nextTemplateId,
      },
      include: {
        template: true,
      },
    });

    await writeAuditLog({
      tenantId: auth.tenantId,
      projectId: existing.projectId,
      actorMembershipId: auth.membershipId,
      entityType: "Document",
      entityId: existing.id,
      action: "document.update",
      previousData: existing,
      newData: updated,
    });

    return res.json(updated);
  }
);

router.get(
  "/:id/detail",
  requireAuth,
  requirePermission(PERMISSIONS.DOCUMENT_VIEW),
  async (req, res) => {
    const auth = req.auth!;
    const { id } = req.params;

    const document = await prisma.document.findFirst({
      where: { id, tenantId: auth.tenantId },
      include: {
        template: true,
        uploadedBy: {
          select: {
            id: true,
            role: true,
            user: { select: { id: true, name: true, email: true } },
          },
        },
        project: {
          select: {
            id: true,
            name: true,
            code: true,
            status: true,
            createdAt: true,
            updatedAt: true,
            client: {
              select: {
                id: true,
                name: true,
                code: true,
              },
            },
          },
        },
      },
    });

    if (!document) {
      return res.status(404).json({ error: "Documento no encontrado" });
    }

    const allowed = await canAccessProject(auth.tenantId, document.projectId, auth.membershipId, auth.role);
    if (!allowed) {
      return res.status(404).json({ error: "Proyecto no encontrado" });
    }

    const [approvals, projectDocuments] = await Promise.all([
      prisma.approvalRequest.findMany({
        where: { tenantId: auth.tenantId, projectId: document.projectId },
        select: {
          id: true,
          type: true,
          title: true,
          status: true,
          dueAt: true,
          createdAt: true,
        },
        orderBy: [{ dueAt: "asc" }, { createdAt: "asc" }],
      }),
      prisma.document.findMany({
        where: { tenantId: auth.tenantId, projectId: document.projectId },
        select: {
          id: true,
          name: true,
          kind: true,
          version: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: "asc" }],
      }),
    ]);

    return res.json({
      document,
      approvals,
      projectDocuments,
    });
  }
);

router.get(
  "/file/:id",
  requireAuth,
  requirePermission(PERMISSIONS.DOCUMENT_VIEW),
  async (req, res) => {
    const auth = req.auth!;
    const document = await prisma.document.findFirst({
      where: { id: req.params.id, tenantId: auth.tenantId },
      select: { id: true, name: true, projectId: true, storagePath: true, metadata: true },
    });

    if (!document) {
      return res.status(404).json({ error: "Documento no encontrado" });
    }

    const allowed = await canAccessProject(auth.tenantId, document.projectId, auth.membershipId, auth.role);
    if (!allowed) {
      return res.status(404).json({ error: "Proyecto no encontrado" });
    }

    if (document.storagePath.startsWith("http://") || document.storagePath.startsWith("https://")) {
      return res.redirect(document.storagePath);
    }
    if (document.storagePath.startsWith("s3://")) {
      return res.status(400).json({ error: "Documento almacenado externamente sin URL publica" });
    }

    const absolutePath = resolveStorageAbsolutePath(document.storagePath);
    try {
      await fs.access(absolutePath);
    } catch {
      return res.status(404).json({ error: "Archivo no disponible" });
    }

    const fileName =
      (document.metadata as Record<string, unknown> | null)?.originalFileName as string | undefined;
    const downloadName = fileName ?? `${document.name}${path.extname(absolutePath)}`;
    return res.download(absolutePath, downloadName);
  }
);

export default router;

function isDocumentKind(kind: string): kind is DocumentKind {
  return (
    kind === "SOW" ||
    kind === "CHANGE_PLAN" ||
    kind === "MINUTES" ||
    kind === "DELIVERABLE" ||
    kind === "OTHER"
  );
}
