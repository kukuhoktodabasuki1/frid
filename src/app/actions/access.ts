"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { requireAccessContext } from "@/lib/guards";
import { hasPermission } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import { ROLES, TENANT_ROLE_KEYS } from "@/lib/roles";

async function requireManageUsers() {
  const context = await requireAccessContext();
  if (!hasPermission(context, PERMISSIONS.TENANT_ROLE_ASSIGN)) {
    redirect("/dashboard?error=forbidden");
  }
  return context;
}

async function getRole(tenantId: string, name: string) {
  const role = await prisma.role.findFirst({ where: { tenantId, name } });
  if (!role) throw new Error(`Role ${name} belum tersedia. Jalankan db:seed.`);
  return role;
}

export async function createTenantUser(formData: FormData) {
  const context = await requireManageUsers();
  const name = String(formData.get("name") || "").trim();
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "bimbel123");
  const roleValue = String(formData.get("role") || ROLES.STUDENT);
  const roleName = TENANT_ROLE_KEYS.find((role) => role === roleValue);
  const branchId = String(formData.get("branchId") || "") || null;

  if (!name || !email || !roleName) return;

  const role = await getRole(context.tenantId, roleName);
  const user = await prisma.user.create({
    data: {
      tenantId: context.tenantId,
      name,
      email,
      passwordHash: await bcrypt.hash(password, 10),
      status: "active",
    },
  });

  await prisma.userRole.create({ data: { userId: user.id, roleId: role.id } });

  if (branchId) {
    const branch = await prisma.branch.findFirst({ where: { id: branchId, tenantId: context.tenantId } });
    if (branch) {
      await prisma.userBranchAssignment.create({
        data: { tenantId: context.tenantId, userId: user.id, branchId: branch.id },
      });
    }
  }

  if (roleName === ROLES.TUTOR) {
    await prisma.tutor.create({ data: { tenantId: context.tenantId, userId: user.id } });
  }
  if (roleName === ROLES.STUDENT) {
    await prisma.student.create({
      data: { tenantId: context.tenantId, branchId, name, status: "active" },
    });
    const student = await prisma.student.findFirst({
      where: { tenantId: context.tenantId, name, code: null },
      orderBy: { createdAt: "desc" },
    });
    if (student) {
      await prisma.studentProfile.create({
        data: { tenantId: context.tenantId, userId: user.id, studentId: student.id },
      });
    }
  }
  if (roleName === ROLES.PARENT) {
    const guardian = await prisma.guardian.create({
      data: { tenantId: context.tenantId, name, email },
    });
    await prisma.guardianProfile.create({
      data: { tenantId: context.tenantId, userId: user.id, guardianId: guardian.id },
    });
  }

  await prisma.auditLog.create({
    data: {
      tenantId: context.tenantId,
      actorId: context.userId,
      action: "access.user.created",
      entityType: "user",
      entityId: user.id,
      afterJson: JSON.stringify({ email, roleName, branchId }),
    },
  });

  revalidatePath("/access");
}

export async function assignUserRole(formData: FormData) {
  const context = await requireManageUsers();
  const userId = String(formData.get("userId") || "");
  const roleName = TENANT_ROLE_KEYS.find((role) => role === String(formData.get("role") || ""));
  if (!userId || !roleName) return;

  const user = await prisma.user.findFirst({ where: { id: userId, tenantId: context.tenantId } });
  if (!user) return;
  const role = await getRole(context.tenantId, roleName);

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId, roleId: role.id } },
    update: {},
    create: { userId, roleId: role.id },
  });

  await prisma.auditLog.create({
    data: {
      tenantId: context.tenantId,
      actorId: context.userId,
      action: "access.role.assigned",
      entityType: "user",
      entityId: userId,
      afterJson: JSON.stringify({ roleName }),
    },
  });
  revalidatePath("/access");
}

export async function assignUserBranch(formData: FormData) {
  const context = await requireManageUsers();
  const userId = String(formData.get("userId") || "");
  const branchId = String(formData.get("branchId") || "");
  if (!userId || !branchId) return;

  const [user, branch] = await Promise.all([
    prisma.user.findFirst({ where: { id: userId, tenantId: context.tenantId } }),
    prisma.branch.findFirst({ where: { id: branchId, tenantId: context.tenantId } }),
  ]);
  if (!user || !branch) return;

  await prisma.userBranchAssignment.upsert({
    where: { tenantId_userId_branchId: { tenantId: context.tenantId, userId, branchId } },
    update: {},
    create: { tenantId: context.tenantId, userId, branchId },
  });

  await prisma.auditLog.create({
    data: {
      tenantId: context.tenantId,
      actorId: context.userId,
      action: "access.branch.assigned",
      entityType: "user",
      entityId: userId,
      afterJson: JSON.stringify({ branchId }),
    },
  });
  revalidatePath("/access");
}

export async function linkParentToStudent(formData: FormData) {
  const context = await requireManageUsers();
  const guardianProfileId = String(formData.get("guardianProfileId") || "");
  const studentId = String(formData.get("studentId") || "");
  const relationship = String(formData.get("relationship") || "GUARDIAN");
  const canViewProgress = formData.get("canViewProgress") === "1";
  const canViewAttendance = formData.get("canViewAttendance") === "1";
  const canViewSchedule = formData.get("canViewSchedule") === "1";
  const canBook = formData.get("canBook") === "1";
  const canPay = formData.get("canPay") === "1";

  if (!guardianProfileId || !studentId) return;

  const [profile, student] = await Promise.all([
    prisma.guardianProfile.findFirst({ where: { id: guardianProfileId, tenantId: context.tenantId } }),
    prisma.student.findFirst({ where: { id: studentId, tenantId: context.tenantId } }),
  ]);
  if (!profile || !student) return;

  await prisma.studentGuardian.upsert({
    where: {
      tenantId_studentId_guardianId: {
        tenantId: context.tenantId,
        studentId: student.id,
        guardianId: profile.guardianId,
      },
    },
    update: {
      status: "ACTIVE",
      relation: relationship,
      canViewProgress,
      canViewAttendance,
      canViewSchedule,
      canBook,
      canPay,
    },
    create: {
      tenantId: context.tenantId,
      studentId: student.id,
      guardianId: profile.guardianId,
      relation: relationship,
      status: "ACTIVE",
      canViewProgress,
      canViewAttendance,
      canViewSchedule,
      canBook,
      canPay,
    },
  });

  await prisma.auditLog.create({
    data: {
      tenantId: context.tenantId,
      actorId: context.userId,
      action: "access.parent_student.linked",
      entityType: "studentGuardian",
      entityId: student.id,
      afterJson: JSON.stringify({ guardianProfileId, relationship }),
    },
  });
  revalidatePath("/access");
}
