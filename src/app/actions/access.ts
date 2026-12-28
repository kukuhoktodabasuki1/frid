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

function accessUrl(kind: "ok" | "error", message: string) {
  return `/access?${new URLSearchParams({ [kind]: message }).toString()}`;
}

function profileUrl(kind: "ok" | "error", message: string) {
  return `/profile?${new URLSearchParams({ [kind]: message }).toString()}`;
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

  if (!name || !email || !roleName) {
    redirect(accessUrl("error", "Nama, email, dan role wajib diisi."));
  }
  if (password.length < 6) {
    redirect(accessUrl("error", "Password awal minimal 6 karakter."));
  }

  const existing = await prisma.user.findFirst({ where: { tenantId: context.tenantId, email } });
  if (existing) {
    redirect(accessUrl("error", `Email ${email} sudah terdaftar atas nama ${existing.name}. Gunakan fitur reset password di tabel user.`));
  }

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
  redirect(accessUrl("ok", `User ${name} (${email}) dibuat dengan role ${roleName}.`));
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

export async function setUserStatus(formData: FormData) {
  const context = await requireManageUsers();
  const userId = String(formData.get("userId") || "");
  const status = String(formData.get("status") || "inactive");
  if (!["active", "inactive"].includes(status)) redirect(accessUrl("error", "Status user tidak valid."));
  if (userId === context.userId) redirect(accessUrl("error", "Tidak bisa mengubah status akun sendiri."));

  const user = await prisma.user.findFirst({
    where: { id: userId, tenantId: context.tenantId },
    include: { userRoles: { include: { role: true } } },
  });
  if (!user) redirect(accessUrl("error", "User tidak ditemukan."));
  if (status === "inactive" && user.userRoles.some((assignment) => assignment.role.name === ROLES.ORGANIZATION_OWNER)) {
    const owners = await prisma.user.count({
      where: {
        tenantId: context.tenantId,
        status: "active",
        userRoles: { some: { role: { name: ROLES.ORGANIZATION_OWNER } } },
      },
    });
    if (owners <= 1) redirect(accessUrl("error", "Minimal satu owner aktif harus tersisa."));
  }

  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { status } }),
    prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: status === "active" ? "access.user.activated" : "access.user.deactivated",
        entityType: "user",
        entityId: user.id,
        beforeJson: JSON.stringify({ status: user.status }),
        afterJson: JSON.stringify({ status }),
      },
    }),
  ]);
  revalidatePath("/access");
  redirect(accessUrl("ok", `User ${user.name} ${status === "active" ? "diaktifkan" : "dinonaktifkan"}.`));
}

export async function deleteTenantUser(formData: FormData) {
  const context = await requireManageUsers();
  const userId = String(formData.get("userId") || "");
  if (userId === context.userId) redirect(accessUrl("error", "Tidak bisa menghapus akun sendiri."));

  const user = await prisma.user.findFirst({
    where: { id: userId, tenantId: context.tenantId },
    include: { userRoles: { include: { role: true } } },
  });
  if (!user) redirect(accessUrl("error", "User tidak ditemukan."));
  if (user.userRoles.some((assignment) => assignment.role.name === ROLES.ORGANIZATION_OWNER)) {
    const owners = await prisma.user.count({
      where: { tenantId: context.tenantId, userRoles: { some: { role: { name: ROLES.ORGANIZATION_OWNER } } } },
    });
    if (owners <= 1) redirect(accessUrl("error", "Owner terakhir tidak bisa dihapus."));
  }

  await prisma.$transaction([
    prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "access.user.deleted",
        entityType: "user",
        entityId: user.id,
        beforeJson: JSON.stringify({ name: user.name, email: user.email }),
      },
    }),
    prisma.user.delete({ where: { id: user.id } }),
  ]);
  revalidatePath("/access");
  redirect(accessUrl("ok", `User ${user.name} (${user.email}) dihapus.`));
}

export async function updateUserPassword(formData: FormData) {
  const context = await requireManageUsers();
  const userId = String(formData.get("userId") || "");
  const password = String(formData.get("password") || "");
  if (password.length < 6) redirect(accessUrl("error", "Password baru minimal 6 karakter."));

  const user = await prisma.user.findFirst({ where: { id: userId, tenantId: context.tenantId } });
  if (!user) redirect(accessUrl("error", "User tidak ditemukan."));

  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(password, 10) } }),
    prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "access.user.password_reset",
        entityType: "user",
        entityId: user.id,
        afterJson: JSON.stringify({ email: user.email }),
      },
    }),
  ]);
  revalidatePath("/access");
  redirect(accessUrl("ok", `Password ${user.name} diperbarui.`));
}

export async function changeOwnPassword(formData: FormData) {
  const context = await requireAccessContext();
  const currentPassword = String(formData.get("currentPassword") || "");
  const newPassword = String(formData.get("newPassword") || "");
  const confirmPassword = String(formData.get("confirmPassword") || "");

  if (newPassword.length < 6) redirect(profileUrl("error", "Password baru minimal 6 karakter."));
  if (newPassword !== confirmPassword) redirect(profileUrl("error", "Konfirmasi password tidak cocok."));

  const user = await prisma.user.findUnique({ where: { id: context.userId } });
  if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    redirect(profileUrl("error", "Password saat ini salah."));
  }

  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(newPassword, 10) } }),
    prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "access.own_password_changed",
        entityType: "user",
        entityId: user.id,
        afterJson: JSON.stringify({ self: true }),
      },
    }),
  ]);
  redirect(profileUrl("ok", "Password Anda diperbarui."));
}
