import "dotenv/config";
import bcrypt from "bcrypt";
import { DocumentKind, PrismaClient, Role } from "@prisma/client";

const prisma = new PrismaClient();

async function upsertUser(email: string, name: string, passwordHash: string) {
  return prisma.user.upsert({
    where: { email },
    update: { name, password: passwordHash },
    create: { email, name, password: passwordHash },
  });
}

async function main() {
  const defaultPassword = "Admin1234!";
  const passwordHash = await bcrypt.hash(defaultPassword, 10);

  const tenant = await prisma.tenant.upsert({
    where: { slug: "abastible-cl" },
    update: { name: "Abastible Chile" },
    create: {
      slug: "abastible-cl",
      name: "Abastible Chile",
    },
  });

  const sandboxTenant = await prisma.tenant.upsert({
    where: { slug: "demo-sandbox" },
    update: { name: "Demo Sandbox" },
    create: {
      slug: "demo-sandbox",
      name: "Demo Sandbox",
    },
  });

  const users = await Promise.all([
    upsertUser("admin@adx.local", "Admin ADX", passwordHash),
    upsertUser("pm@adx.local", "Project Manager", passwordHash),
    upsertUser("consultor@adx.local", "Consultor ADX", passwordHash),
    upsertUser("finanzas@adx.local", "Finanzas ADX", passwordHash),
    upsertUser("cliente@adx.local", "Cliente Abastible", passwordHash),
    upsertUser("sponsor@adx.local", "Sponsor Ejecutivo", passwordHash),
    upsertUser("change@adx.local", "Change Manager", passwordHash),
  ]);

  const roleByEmail: Record<string, Role> = {
    "admin@adx.local": "ADMIN",
    "pm@adx.local": "PM",
    "consultor@adx.local": "CONSULTOR",
    "finanzas@adx.local": "FINANZAS",
    "cliente@adx.local": "CLIENTE",
    "sponsor@adx.local": "SPONSOR",
    "change@adx.local": "CHANGE_MANAGER",
  };

  const memberships = [];
  for (const user of users) {
    const membership = await prisma.membership.upsert({
      where: {
        userId_tenantId: { userId: user.id, tenantId: tenant.id },
      },
      update: {
        role: roleByEmail[user.email],
        isActive: true,
      },
      create: {
        userId: user.id,
        tenantId: tenant.id,
        role: roleByEmail[user.email],
        isActive: true,
      },
    });
    memberships.push(membership);
  }

  await prisma.membership.upsert({
    where: {
      userId_tenantId: { userId: users[0].id, tenantId: sandboxTenant.id },
    },
    update: { role: "ADMIN", isActive: true },
    create: {
      userId: users[0].id,
      tenantId: sandboxTenant.id,
      role: "ADMIN",
      isActive: true,
    },
  });

  const clientAbastible = await prisma.clientAccount.upsert({
    where: {
      tenantId_name: {
        tenantId: tenant.id,
        name: "Abastible",
      },
    },
    update: {
      code: "ABASTIBLE",
    },
    create: {
      tenantId: tenant.id,
      name: "Abastible",
      code: "ABASTIBLE",
    },
  });

  const clientMetrogas = await prisma.clientAccount.upsert({
    where: {
      tenantId_name: {
        tenantId: tenant.id,
        name: "Metrogas",
      },
    },
    update: {
      code: "METROGAS",
    },
    create: {
      tenantId: tenant.id,
      name: "Metrogas",
      code: "METROGAS",
    },
  });

  const adminMembership = memberships.find((item) => item.role === "ADMIN");
  if (!adminMembership) {
    throw new Error("No se encontro membresia ADMIN");
  }

  const project = await prisma.project.upsert({
    where: {
      tenantId_code: {
        tenantId: tenant.id,
        code: "ABA-PORTAL",
      },
    },
    update: {
      name: "Portal de Proveedores",
      description: "Gestion del cambio para adopcion/migracion al nuevo portal.",
      clientId: clientAbastible.id,
      status: "ACTIVE",
      createdById: adminMembership.id,
    },
    create: {
      tenantId: tenant.id,
      clientId: clientAbastible.id,
      createdById: adminMembership.id,
      code: "ABA-PORTAL",
      name: "Portal de Proveedores",
      description: "Gestion del cambio para adopcion/migracion al nuevo portal.",
      status: "ACTIVE",
    },
  });

  const secondProject = await prisma.project.upsert({
    where: {
      tenantId_code: {
        tenantId: tenant.id,
        code: "MET-CAPEX",
      },
    },
    update: {
      name: "Programa CAPEX 2026",
      description: "Roadmap de transformacion y adopcion de procesos internos.",
      clientId: clientMetrogas.id,
      status: "ACTIVE",
      createdById: adminMembership.id,
    },
    create: {
      tenantId: tenant.id,
      clientId: clientMetrogas.id,
      createdById: adminMembership.id,
      code: "MET-CAPEX",
      name: "Programa CAPEX 2026",
      description: "Roadmap de transformacion y adopcion de procesos internos.",
      status: "ACTIVE",
    },
  });

  for (const membership of memberships) {
    await prisma.projectMember.upsert({
      where: {
        projectId_membershipId: {
          projectId: project.id,
          membershipId: membership.id,
        },
      },
      update: {},
      create: {
        projectId: project.id,
        membershipId: membership.id,
      },
    });
  }

  for (const membership of memberships.filter((item) =>
    ["ADMIN", "PM", "CONSULTOR", "CHANGE_MANAGER"].includes(item.role)
  )) {
    await prisma.projectMember.upsert({
      where: {
        projectId_membershipId: {
          projectId: secondProject.id,
          membershipId: membership.id,
        },
      },
      update: {},
      create: {
        projectId: secondProject.id,
        membershipId: membership.id,
      },
    });
  }

  const sowTemplate = await prisma.documentTemplate.upsert({
    where: {
      tenantId_name_kind: {
        tenantId: tenant.id,
        name: "SOW Base Consultoria",
        kind: "SOW",
      },
    },
    update: {
      body: {
        sections: [
          "Objetivo",
          "Alcance",
          "Criterios de exito",
          "Plan de trabajo",
          "Riesgos",
          "Aprobaciones",
        ],
      },
    },
    create: {
      tenantId: tenant.id,
      createdById: adminMembership.id,
      name: "SOW Base Consultoria",
      kind: "SOW",
      body: {
        sections: [
          "Objetivo",
          "Alcance",
          "Criterios de exito",
          "Plan de trabajo",
          "Riesgos",
          "Aprobaciones",
        ],
      },
    },
  });

  const hasSow = await prisma.document.findFirst({
    where: {
      tenantId: tenant.id,
      projectId: project.id,
      name: "SOW - Portal de Proveedores",
    },
  });

  if (!hasSow) {
    await prisma.document.create({
      data: {
        tenantId: tenant.id,
        projectId: project.id,
        templateId: sowTemplate.id,
        uploadedById: adminMembership.id,
        name: "SOW - Portal de Proveedores",
        kind: DocumentKind.SOW,
        storagePath: "s3://adx-docs/abastible/sow-v1.docx",
        metadata: {
          owner: "PMO",
          versionLabel: "v1.0",
        },
      },
    });
  }

  const pendingHours = await prisma.approvalRequest.findFirst({
    where: {
      tenantId: tenant.id,
      projectId: project.id,
      title: "Aprobacion horas consultoria Semana 07",
    },
  });

  if (!pendingHours) {
    await prisma.approvalRequest.create({
      data: {
        tenantId: tenant.id,
        projectId: project.id,
        requestedById: memberships.find((item) => item.role === "CONSULTOR")!.id,
        type: "HOURS",
        title: "Aprobacion horas consultoria Semana 07",
        description: "Carga de 38.5 horas en frente de adopcion",
        hours: 38.5,
        dueAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 2),
      },
    });
  }

  await prisma.notification.create({
    data: {
      tenantId: tenant.id,
      membershipId: memberships.find((item) => item.role === "PM")!.id,
      projectId: project.id,
      type: "MILESTONE",
      title: "Hito en 3 dias",
      message: "Workshop de adopcion con stakeholders clave.",
      dueAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 3),
    },
  });

  console.log("Seed completado");
  console.log(`Password comun para usuarios demo: ${defaultPassword}`);
}

main()
  .catch((error) => {
    console.error("Seed error:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
