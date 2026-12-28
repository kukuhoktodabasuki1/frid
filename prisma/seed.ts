import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { ALL_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, PERMISSION_DEFINITIONS } from "../src/lib/permissions";
import { ALL_ROLE_KEYS, ROLE_LABELS, ROLES, type RoleKey } from "../src/lib/roles";

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash("admin123", 10);

  // Platform super admin (independent of tenant users).
  const platformRole = await prisma.platformRole.upsert({
    where: { key: ROLES.PLATFORM_SUPER_ADMIN },
    update: { name: ROLE_LABELS[ROLES.PLATFORM_SUPER_ADMIN] },
    create: {
      key: ROLES.PLATFORM_SUPER_ADMIN,
      name: ROLE_LABELS[ROLES.PLATFORM_SUPER_ADMIN],
      isSystem: true,
    },
  });
  const platformAdmin = await prisma.platformUser.upsert({
    where: { email: "superadmin@bimbel.test" },
    update: { name: "Platform Super Admin", passwordHash, status: "ACTIVE" },
    create: {
      email: "superadmin@bimbel.test",
      name: "Platform Super Admin",
      passwordHash,
      status: "ACTIVE",
    },
  });
  await prisma.platformUserRole.upsert({
    where: {
      platformUserId_platformRoleId: {
        platformUserId: platformAdmin.id,
        platformRoleId: platformRole.id,
      },
    },
    update: {},
    create: { platformUserId: platformAdmin.id, platformRoleId: platformRole.id },
  });

  const tenant = await prisma.tenant.upsert({
    where: { slug: "bimbel-demo" },
    update: { status: "ACTIVE" },
    create: {
      name: "Bimbel Demo",
      slug: "bimbel-demo",
      timezone: "Asia/Jakarta",
      status: "ACTIVE",
      autoBillingEnabled: true,
      billingDueDay: 10,
      billingBankInfo: "BCA 1234567890 a.n. Bimbel Demo\nQRIS / DANA / GoPay: 0812-3456-7890\nSetelah transfer, klik Bayar di Portal Orang Tua dan isi nomor referensi.",
    },
  });

  const branch = await prisma.branch.findFirst({ where: { tenantId: tenant.id, isDefault: true } })
    ?? await prisma.branch.create({
        data: { tenantId: tenant.id, name: "Cabang Utama", code: "PUSAT", isDefault: true },
      });

  // Permission catalog scoped per tenant.
  for (const def of PERMISSION_DEFINITIONS) {
    await prisma.permission.upsert({
      where: { tenantId_key: { tenantId: tenant.id, key: def.key } },
      update: { module: def.module, resource: def.resource, action: def.action, description: def.description },
      create: {
        tenantId: tenant.id,
        key: def.key,
        module: def.module,
        resource: def.resource,
        action: def.action,
        description: def.description,
      },
    });
  }

  const roleMap: Record<string, string> = {};

  for (const roleName of ALL_ROLE_KEYS) {
    const r = await prisma.role.upsert({
      where: { tenantId_name: { tenantId: tenant.id, name: roleName } },
      update: {
        label: ROLE_LABELS[roleName as RoleKey],
        scopeType: roleName === ROLES.PLATFORM_SUPER_ADMIN ? "PLATFORM" : "TENANT",
        isSystem: true,
      },
      create: {
        tenantId: tenant.id,
        name: roleName,
        label: ROLE_LABELS[roleName as RoleKey],
        scopeType: roleName === ROLES.PLATFORM_SUPER_ADMIN ? "PLATFORM" : "TENANT",
        isSystem: true,
      },
    });
    roleMap[roleName] = r.id;
  }

  // Role -> permission mapping.
  for (const roleName of ALL_ROLE_KEYS) {
    const keys = new Set<string>(DEFAULT_ROLE_PERMISSIONS[roleName as RoleKey] ?? []);
    if (roleName === ROLES.ORGANIZATION_OWNER) {
      ALL_PERMISSIONS.forEach((p) => keys.add(p));
    }
    for (const key of keys) {
      const permission = await prisma.permission.findFirst({ where: { tenantId: tenant.id, key } });
      if (!permission) continue;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: roleMap[roleName], permissionId: permission.id } },
        update: {},
        create: { roleId: roleMap[roleName], permissionId: permission.id },
      });
    }
  }

  // Demo tenant users for every tenant role.
  const demoUsers: Array<{ role: RoleKey; email: string; name: string; branch?: boolean }> = [
    { role: ROLES.ORGANIZATION_OWNER, email: "owner@bimbel.test", name: "Owner Demo" },
    { role: ROLES.BRANCH_MANAGER, email: "manager@bimbel.test", name: "Branch Manager Demo", branch: true },
    { role: ROLES.ADMIN, email: "admin@bimbel.test", name: "Admin Demo", branch: true },
    { role: ROLES.ACADEMIC_COORDINATOR, email: "academic@bimbel.test", name: "Academic Coordinator Demo", branch: true },
    { role: ROLES.TUTOR, email: "tutor@bimbel.test", name: "Tutor Demo", branch: true },
    { role: ROLES.FINANCE, email: "finance@bimbel.test", name: "Finance Demo" },
    { role: ROLES.STUDENT, email: "student@bimbel.test", name: "Student Demo", branch: true },
    { role: ROLES.PARENT, email: "parent@bimbel.test", name: "Parent Demo", branch: true },
  ];

  for (const item of demoUsers) {
    const user = await prisma.user.upsert({
      where: { tenantId_email: { tenantId: tenant.id, email: item.email } },
      update: { name: item.name, passwordHash, status: "active" },
      create: { tenantId: tenant.id, email: item.email, name: item.name, passwordHash, status: "active" },
    });

    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: roleMap[item.role] } },
      update: {},
      create: { userId: user.id, roleId: roleMap[item.role] },
    });

    if (item.branch) {
      await prisma.userBranchAssignment.upsert({
        where: {
          tenantId_userId_branchId: { tenantId: tenant.id, userId: user.id, branchId: branch.id },
        },
        update: {},
        create: { tenantId: tenant.id, userId: user.id, branchId: branch.id },
      });
    }
  }

  const tutorUser = await prisma.user.findFirst({ where: { tenantId: tenant.id, email: "tutor@bimbel.test" } });
  if (tutorUser) {
    await prisma.tutor.upsert({
      where: { userId: tutorUser.id },
      update: { tenantId: tenant.id, status: "active" },
      create: { tenantId: tenant.id, userId: tutorUser.id, status: "active" },
    });
  }

  // Legacy role aliases keep older actions working during migration.
  const legacyRoles: Array<{ name: string; label: string; source: RoleKey }> = [
    { name: "OWNER", label: "Owner (legacy)", source: ROLES.ORGANIZATION_OWNER },
    { name: "ADMIN_OPS", label: "Admin Operasional (legacy)", source: ROLES.ADMIN },
    { name: "ADMIN_FINANCE", label: "Admin Keuangan (legacy)", source: ROLES.FINANCE },
  ];
  for (const legacy of legacyRoles) {
    const role = await prisma.role.upsert({
      where: { tenantId_name: { tenantId: tenant.id, name: legacy.name } },
      update: { label: legacy.label, isSystem: true, scopeType: "TENANT" },
      create: {
        tenantId: tenant.id,
        name: legacy.name,
        label: legacy.label,
        isSystem: true,
        scopeType: "TENANT",
      },
    });
    const sourceKeys = DEFAULT_ROLE_PERMISSIONS[legacy.source];
    for (const key of sourceKeys) {
      const permission = await prisma.permission.findFirst({ where: { tenantId: tenant.id, key } });
      if (!permission) continue;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }
  }

  const owner = await prisma.user.findFirst({ where: { tenantId: tenant.id, email: "owner@bimbel.test" } });
  for (const legacy of legacyRoles) {
    const role = await prisma.role.findFirst({ where: { tenantId: tenant.id, name: legacy.name } });
    if (owner && role) {
      await prisma.userRole.upsert({
        where: { userId_roleId: { userId: owner.id, roleId: role.id } },
        update: {},
        create: { userId: owner.id, roleId: role.id },
      });
    }
  }

  const subjects = ["Matematika", "Bahasa Inggris", "IPA"];
  for (const name of subjects) {
    await prisma.subject.upsert({
      where: { tenantId_name: { tenantId: tenant.id, name } },
      update: {},
      create: { tenantId: tenant.id, name },
    });
  }

  const math = await prisma.subject.findFirst({ where: { tenantId: tenant.id, name: "Matematika" } });
  if (math) {
    const existing = await prisma.package.findFirst({ where: { tenantId: tenant.id, name: "Paket Matematika 8 Sesi" } });
    if (!existing) {
      await prisma.package.create({
        data: {
          tenantId: tenant.id,
          name: "Paket Matematika 8 Sesi",
          description: "8 sesi, berlaku 30 hari",
          type: "regular",
          mode: "offline",
          subjectId: math.id,
          price: 400000,
          sessionQuota: 8,
          validityDays: 30,
        },
      });
    }
  }

  // Demo student + parent relationship for parent-child access checks.
  const studentUser = await prisma.user.findFirst({ where: { tenantId: tenant.id, email: "student@bimbel.test" } });
  const parentUser = await prisma.user.findFirst({ where: { tenantId: tenant.id, email: "parent@bimbel.test" } });
  let student = studentUser
    ? await prisma.student.findFirst({ where: { tenantId: tenant.id, name: studentUser.name } })
    : null;
  if (studentUser && !student) {
    student = await prisma.student.create({
      data: { tenantId: tenant.id, branchId: branch.id, name: studentUser.name, status: "active" },
    });
  }
  if (studentUser && student) {
    await prisma.studentProfile.upsert({
      where: { userId: studentUser.id },
      update: { tenantId: tenant.id, studentId: student.id },
      create: { tenantId: tenant.id, userId: studentUser.id, studentId: student.id },
    });
    // Demo kartu RFID untuk halaman Scan Kartu.
    if (!student.rfidUid) {
      student = await prisma.student.update({
        where: { id: student.id },
        data: { rfidUid: "DEMO-CARD-001" },
      });
    }
  }
  if (parentUser) {
    let guardian = await prisma.guardian.findFirst({ where: { tenantId: tenant.id, name: parentUser.name } });
    if (!guardian) {
      guardian = await prisma.guardian.create({
        data: { tenantId: tenant.id, name: parentUser.name, email: parentUser.email },
      });
    }
    await prisma.guardianProfile.upsert({
      where: { userId: parentUser.id },
      update: { tenantId: tenant.id, guardianId: guardian.id },
      create: { tenantId: tenant.id, userId: parentUser.id, guardianId: guardian.id },
    });
    if (student) {
      await prisma.studentGuardian.upsert({
        where: {
          tenantId_studentId_guardianId: {
            tenantId: tenant.id,
            studentId: student.id,
            guardianId: guardian.id,
          },
        },
        update: { status: "ACTIVE", relation: "GUARDIAN", isPrimary: true },
        create: {
          tenantId: tenant.id,
          studentId: student.id,
          guardianId: guardian.id,
          relation: "GUARDIAN",
          status: "ACTIVE",
          isPrimary: true,
          canViewProgress: true,
          canViewAttendance: true,
          canViewSchedule: true,
          canBook: false,
          canPay: true,
        },
      });
    }
  }

  // Contoh tagihan bulanan untuk siswa demo (idempotent, tidak menimpa jika sudah ada).
  if (student) {
    const now = new Date();
    const currentPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const existingPlan = await prisma.monthlyBillingPlan.findFirst({
      where: { tenantId: tenant.id, studentId: student.id, title: "SPP Bulanan" },
    });
    if (!existingPlan) {
      await prisma.monthlyBillingPlan.create({
        data: {
          tenantId: tenant.id,
          studentId: student.id,
          title: "SPP Bulanan",
          amount: 400000,
          discountAmount: 0,
          dueDay: 10,
          startPeriod: currentPeriod,
          status: "active",
        },
      });
    }
  }

  // Konfigurasi default Lead Management, Admission Management, dan Registration Workflow.
  const workflowDefaults = {
    leadStages: [
      { key: "new", label: "Baru" },
      { key: "contacted", label: "Dihubungi" },
      { key: "trial", label: "Trial" },
      { key: "qualified", label: "Terkualifikasi" },
      { key: "lost", label: "Batal" },
    ],
    admissionStages: [
      { key: "draft", label: "Draft" },
      { key: "submitted", label: "Diajukan" },
      { key: "approved", label: "Disetujui" },
      { key: "rejected", label: "Ditolak" },
    ],
    registrationStages: [
      { key: "pending", label: "Menunggu" },
      { key: "verified", label: "Terverifikasi" },
      { key: "enrolled", label: "Terdaftar" },
      { key: "canceled", label: "Batal" },
    ],
  };
  await prisma.tenantWorkflowConfig.upsert({
    where: { tenantId: tenant.id },
    update: {},
    create: {
      tenantId: tenant.id,
      leadStages: JSON.stringify(workflowDefaults.leadStages),
      admissionStages: JSON.stringify(workflowDefaults.admissionStages),
      registrationStages: JSON.stringify(workflowDefaults.registrationStages),
      requireApproval: true,
      autoCreateStudentOnEnroll: true,
    },
  });

  // Katalog plan langganan (dipakai halaman /subscription).
  const subscriptionPlans = [
    {
      code: "basic-monthly",
      name: "Basic",
      tier: "basic",
      billingCycle: "MONTHLY",
      limits: { students: 50, branches: 1, storage_mb: 500 },
      features: { portal: true },
    },
    {
      code: "pro-monthly",
      name: "Pro",
      tier: "pro",
      billingCycle: "MONTHLY",
      limits: { students: 250, branches: 3, storage_mb: 2048 },
      features: { portal: true, rfid: true },
    },
    {
      code: "enterprise-monthly",
      name: "Enterprise",
      tier: "enterprise",
      billingCycle: "MONTHLY",
      limits: { students: 2000, branches: 10, storage_mb: 10240 },
      features: { portal: true, rfid: true, priority_support: true },
    },
  ];
  for (const plan of subscriptionPlans) {
    await prisma.subscriptionPlan.upsert({
      where: { code: plan.code },
      update: {
        name: plan.name,
        tier: plan.tier,
        billingCycle: plan.billingCycle,
        limits: JSON.stringify(plan.limits),
        features: JSON.stringify(plan.features),
      },
      create: {
        code: plan.code,
        name: plan.name,
        tier: plan.tier,
        billingCycle: plan.billingCycle,
        limits: JSON.stringify(plan.limits),
        features: JSON.stringify(plan.features),
      },
    });
  }

  console.log("Seeded RBAC:", {
    tenant: tenant.slug,
    branch: branch.name,
    roles: ALL_ROLE_KEYS.length,
    permissions: ALL_PERMISSIONS.length,
    users: demoUsers.length,
    platformAdmin: platformAdmin.email,
    password: "admin123",
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
