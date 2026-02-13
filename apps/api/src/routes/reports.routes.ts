import { Router } from "express";
import { ApprovalStatus, ProjectStatus } from "@prisma/client";
import { prisma } from "../db/prisma";
import { PERMISSIONS } from "../auth/permissions";
import { requireAuth } from "../middlewares/requireAuth";
import { requirePermission } from "../middlewares/requirePermission";
import { buildWorkbookXlsx } from "../utils/xlsx";

const router = Router();

router.get(
  "/dashboard",
  requireAuth,
  requirePermission(PERMISSIONS.REPORT_VIEW),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;

    const [projectCount, pendingApprovals, overdueApprovals, documentCount, unreadNotifications] =
      await Promise.all([
        prisma.project.count({ where: { tenantId } }),
        prisma.approvalRequest.count({
          where: { tenantId, status: "PENDING" },
        }),
        prisma.approvalRequest.count({
          where: { tenantId, status: "PENDING", dueAt: { lt: new Date() } },
        }),
        prisma.document.count({ where: { tenantId } }),
        prisma.notification.count({
          where: {
            tenantId,
            membershipId: req.auth!.membershipId,
            status: { not: "READ" },
          },
        }),
      ]);

    return res.json({
      projectCount,
      pendingApprovals,
      overdueApprovals,
      documentCount,
      unreadNotifications,
    });
  }
);

router.get(
  "/portfolio",
  requireAuth,
  requirePermission(PERMISSIONS.REPORT_VIEW),
  async (req, res) => {
    const filters = parseFilters(req.query);
    const rows = await getPortfolioRows(req.auth!.tenantId, filters);
    return res.json(rows);
  }
);

router.get(
  "/portfolio/export.csv",
  requireAuth,
  requirePermission(PERMISSIONS.REPORT_EXPORT),
  async (req, res) => {
    const filters = parseFilters(req.query);
    const rows = await getPortfolioRows(req.auth!.tenantId, filters);

    const header = [
      "Project ID",
      "Project",
      "Code",
      "Status",
      "Client",
      "Approvals",
      "Approvals Pending",
      "Documents",
      "Created At",
    ];

    const csvRows = rows.map((row) =>
      [
        row.projectId,
        sanitizeCsv(row.projectName),
        sanitizeCsv(row.projectCode ?? ""),
        row.projectStatus,
        sanitizeCsv(row.clientName),
        String(row.approvalsTotal),
        String(row.approvalsPending),
        String(row.documentsTotal),
        row.createdAt,
      ].join(",")
    );

    const csv = [header.join(","), ...csvRows].join("\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", "attachment; filename=portfolio-report.csv");
    return res.send(csv);
  }
);

router.get(
  "/portfolio/export.xlsx",
  requireAuth,
  requirePermission(PERMISSIONS.REPORT_EXPORT),
  async (req, res) => {
    const filters = parseFilters(req.query);
    const rows = await getPortfolioRows(req.auth!.tenantId, filters);

    const workbook = buildWorkbookXlsx([
      {
        name: "Portfolio",
        columns: [
          "Project ID",
          "Project",
          "Code",
          "Status",
          "Client",
          "Approvals",
          "Approvals Pending",
          "Documents",
          "Created At",
        ],
        rows: rows.map((row) => [
          row.projectId,
          row.projectName,
          row.projectCode ?? "",
          row.projectStatus,
          row.clientName,
          row.approvalsTotal,
          row.approvalsPending,
          row.documentsTotal,
          row.createdAt,
        ]),
      },
    ]);

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader("Content-Disposition", "attachment; filename=portfolio-report.xlsx");
    return res.send(workbook);
  }
);

type PortfolioFilters = {
  clientId?: string;
  status?: ProjectStatus;
  createdFrom?: Date;
  createdTo?: Date;
};

function parseFilters(query: Record<string, unknown>): PortfolioFilters {
  const statusRaw = typeof query.status === "string" ? query.status : undefined;
  const createdFrom = typeof query.createdFrom === "string" ? new Date(query.createdFrom) : undefined;
  const createdTo = typeof query.createdTo === "string" ? new Date(query.createdTo) : undefined;

  return {
    clientId: typeof query.clientId === "string" ? query.clientId : undefined,
    status: isProjectStatus(statusRaw) ? statusRaw : undefined,
    createdFrom: createdFrom && !Number.isNaN(createdFrom.getTime()) ? createdFrom : undefined,
    createdTo: createdTo && !Number.isNaN(createdTo.getTime()) ? createdTo : undefined,
  };
}

function isProjectStatus(value: string | undefined): value is ProjectStatus {
  return Boolean(
    value && ["DRAFT", "ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"].includes(value)
  );
}

async function getPortfolioRows(tenantId: string, filters: PortfolioFilters) {
  const projects = await prisma.project.findMany({
    where: {
      tenantId,
      clientId: filters.clientId ?? undefined,
      status: filters.status ?? undefined,
      createdAt:
        filters.createdFrom || filters.createdTo
          ? {
              gte: filters.createdFrom,
              lte: filters.createdTo,
            }
          : undefined,
    },
    include: {
      client: { select: { id: true, name: true, code: true } },
      _count: {
        select: {
          approvals: true,
          documents: true,
        },
      },
    },
    orderBy: [{ client: { name: "asc" } }, { name: "asc" }],
  });

  const projectIds = projects.map((project) => project.id);
  const pendingByProject =
    projectIds.length === 0
      ? []
      : await prisma.approvalRequest.groupBy({
          by: ["projectId"],
          where: {
            tenantId,
            status: ApprovalStatus.PENDING,
            projectId: { in: projectIds },
          },
          _count: { _all: true },
        });

  const pendingMap = new Map(pendingByProject.map((row) => [row.projectId, row._count._all]));

  return projects.map((project) => ({
    projectId: project.id,
    projectName: project.name,
    projectCode: project.code,
    projectStatus: project.status,
    clientName: project.client?.name ?? "Sin cliente",
    approvalsTotal: project._count.approvals,
    approvalsPending: pendingMap.get(project.id) ?? 0,
    documentsTotal: project._count.documents,
    createdAt: project.createdAt.toISOString(),
  }));
}

function sanitizeCsv(value: string): string {
  const normalized = value.replace(/"/g, "\"\"");
  return `"${normalized}"`;
}

export default router;
