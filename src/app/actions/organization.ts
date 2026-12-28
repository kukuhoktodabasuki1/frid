"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isBranchWide, isTenantWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";

const DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const;

function orgUrl(kind: "ok" | "error", message: string) {
  return `/organization?${new URLSearchParams({ [kind]: message }).toString()}`;
}

function text(formData: FormData, key: string) {
  return String(formData.get(key) || "").trim();
}

function optional(formData: FormData, key: string) {
  return text(formData, key) || null;
}

function deny(): never {
  redirect("/dashboard?error=forbidden");
}

export async function updateOrganizationProfile(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_ORGANIZATION_UPDATE);
  if (!isBranchWide(context)) deny();
  const name = text(formData, "name");
  if (!name) redirect(orgUrl("error", "Nama organisasi wajib diisi."));

  const tenant = await prisma.tenant.findUnique({ where: { id: context.tenantId } });
  if (!tenant) deny();

  const hours = DAYS.map((day) => ({
    day,
    open: text(formData, `hours_${day}_open`),
    close: text(formData, `hours_${day}_close`),
  })).filter((entry) => entry.open && entry.close);

  let branding: Record<string, unknown> = {};
  try {
    branding = JSON.parse(tenant.branding || "{}");
  } catch {
    branding = {};
  }
  const brandColor = text(formData, "brandColor");
  if (brandColor) branding.color = brandColor;
  else delete branding.color;

  const data = {
    name,
    legalName: optional(formData, "legalName"),
    timezone: text(formData, "timezone") || "Asia/Jakarta",
    email: optional(formData, "email"),
    phone: optional(formData, "phone"),
    whatsapp: optional(formData, "whatsapp"),
    website: optional(formData, "website"),
    contactPerson: optional(formData, "contactPerson"),
    addressLine: optional(formData, "addressLine"),
    city: optional(formData, "city"),
    province: optional(formData, "province"),
    postalCode: optional(formData, "postalCode"),
    country: text(formData, "country") || "ID",
    registrationNumber: optional(formData, "registrationNumber"),
    businessType: optional(formData, "businessType"),
    description: optional(formData, "description"),
    logoUrl: optional(formData, "logoUrl"),
    defaultOperatingHours: JSON.stringify(hours),
    branding: JSON.stringify(branding),
  };

  await prisma.$transaction([
    prisma.tenant.update({ where: { id: context.tenantId }, data }),
    prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "organization.profile_update",
        entityType: "tenant",
        entityId: context.tenantId,
        beforeJson: JSON.stringify({ name: tenant.name, timezone: tenant.timezone }),
        afterJson: JSON.stringify({ name, timezone: data.timezone }),
      },
    }),
  ]);
  revalidatePath("/organization");
  redirect(orgUrl("ok", "Profil organisasi diperbarui."));
}

export async function createBranch(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_BRANCH_CREATE);
  if (!isBranchWide(context)) deny();
  const name = text(formData, "name");
  if (!name) redirect(orgUrl("error", "Nama cabang wajib diisi."));
  const code = optional(formData, "code");
  const timezone = text(formData, "timezone") || "Asia/Jakarta";
  const hasBranch = await prisma.branch.count({ where: { tenantId: context.tenantId } });

  try {
    const branch = await prisma.branch.create({
      data: {
        tenantId: context.tenantId,
        name,
        code,
        timezone,
        isDefault: hasBranch === 0,
        isMain: hasBranch === 0,
        createdBy: context.userId,
        updatedBy: context.userId,
      },
    });
    await prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "branch.create",
        entityType: "branch",
        entityId: branch.id,
        afterJson: JSON.stringify({ name, code, timezone }),
      },
    });
  } catch (error) {
    if ((error as { code?: string })?.code === "P2002") {
      redirect(orgUrl("error", `Kode cabang "${code}" sudah dipakai.`));
    }
    throw error;
  }
  revalidatePath("/organization");
  redirect(orgUrl("ok", `Cabang ${name} ditambahkan.`));
}

export async function updateBranch(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_BRANCH_UPDATE);
  const id = text(formData, "id");
  const branch = await prisma.branch.findFirst({ where: { id, tenantId: context.tenantId } });
  if (!branch) redirect(orgUrl("error", "Cabang tidak ditemukan."));
  if (!isTenantWide(context) && !context.branchIds.includes(branch.id)) deny();
  const name = text(formData, "name") || branch.name;

  await prisma.$transaction([
    prisma.branch.update({
      where: { id: branch.id },
      data: {
        name,
        code: optional(formData, "code"),
        timezone: text(formData, "timezone") || branch.timezone,
        email: optional(formData, "email"),
        phone: optional(formData, "phone"),
        contactPerson: optional(formData, "contactPerson"),
        addressLine: optional(formData, "addressLine"),
        city: optional(formData, "city"),
        province: optional(formData, "province"),
        postalCode: optional(formData, "postalCode"),
        country: text(formData, "country") || "ID",
        updatedBy: context.userId,
      },
    }),
    prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "branch.update",
        entityType: "branch",
        entityId: branch.id,
        beforeJson: JSON.stringify({ name: branch.name, code: branch.code }),
        afterJson: JSON.stringify({ name }),
      },
    }),
  ]);
  revalidatePath("/organization");
  redirect(orgUrl("ok", `Cabang ${name} diperbarui.`));
}

export async function changeBranchStatus(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_BRANCH_UPDATE);
  const id = text(formData, "id");
  const status = text(formData, "status");
  const reason = optional(formData, "statusReason");
  if (!["ACTIVE", "INACTIVE", "CLOSED"].includes(status)) {
    redirect(orgUrl("error", "Status cabang tidak valid."));
  }
  const branch = await prisma.branch.findFirst({ where: { id, tenantId: context.tenantId } });
  if (!branch) redirect(orgUrl("error", "Cabang tidak ditemukan."));
  if (!isTenantWide(context) && !context.branchIds.includes(branch.id)) deny();

  if (status !== "ACTIVE") {
    const active = await prisma.branch.count({ where: { tenantId: context.tenantId, status: "ACTIVE" } });
    if (active <= 1) redirect(orgUrl("error", "Minimal satu cabang harus berstatus ACTIVE."));
  }

  await prisma.$transaction([
    prisma.branch.update({
      where: { id: branch.id },
      data: {
        status,
        statusReason: reason,
        closedAt: status === "CLOSED" ? new Date() : null,
        updatedBy: context.userId,
      },
    }),
    prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "branch.status_change",
        entityType: "branch",
        entityId: branch.id,
        beforeJson: JSON.stringify({ status: branch.status }),
        afterJson: JSON.stringify({ status, reason }),
      },
    }),
  ]);
  revalidatePath("/organization");
  redirect(orgUrl("ok", `Status cabang ${branch.name} menjadi ${status}.`));
}

export async function assignBranchStaff(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_ROLE_ASSIGN);
  const branchId = text(formData, "branchId");
  const userId = text(formData, "userId");
  const role = text(formData, "role") || "STAFF";
  if (!isTenantWide(context) && !context.branchIds.includes(branchId)) deny();
  const [branch, user] = await Promise.all([
    prisma.branch.findFirst({ where: { id: branchId, tenantId: context.tenantId } }),
    prisma.user.findFirst({ where: { id: userId, tenantId: context.tenantId } }),
  ]);
  if (!branch || !user) redirect(orgUrl("error", "Cabang atau pengguna tidak ditemukan."));

  const assignment = await prisma.userBranchAssignment.upsert({
    where: { tenantId_userId_branchId: { tenantId: context.tenantId, userId, branchId } },
    update: { role, status: "ACTIVE", endDate: null, endedBy: null, startDate: new Date() },
    create: { tenantId: context.tenantId, userId, branchId, role, status: "ACTIVE" },
  });
  await prisma.auditLog.create({
    data: {
      tenantId: context.tenantId,
      actorId: context.userId,
      action: "branch.staff_assign",
      entityType: "userBranchAssignment",
      entityId: assignment.id,
      afterJson: JSON.stringify({ branchId, userId, role }),
    },
  });
  revalidatePath("/organization");
  revalidatePath("/access");
  redirect(orgUrl("ok", `${user.name} ditugaskan ke ${branch.name} sebagai ${role}.`));
}

export async function endBranchStaffAssignment(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_ROLE_ASSIGN);
  const id = text(formData, "id");
  const assignment = await prisma.userBranchAssignment.findFirst({
    where: { id, tenantId: context.tenantId },
    include: { user: true, branch: true },
  });
  if (!assignment) redirect(orgUrl("error", "Penugasan tidak ditemukan."));
  if (!isTenantWide(context) && !context.branchIds.includes(assignment.branchId)) deny();

  await prisma.$transaction([
    prisma.userBranchAssignment.update({
      where: { id: assignment.id },
      data: { status: "ENDED", endDate: new Date(), endedBy: context.userId },
    }),
    prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "branch.staff_end",
        entityType: "userBranchAssignment",
        entityId: assignment.id,
        beforeJson: JSON.stringify({ status: assignment.status, role: assignment.role }),
        afterJson: JSON.stringify({ status: "ENDED" }),
      },
    }),
  ]);
  revalidatePath("/organization");
  revalidatePath("/access");
  redirect(orgUrl("ok", `Penugasan ${assignment.user.name} di ${assignment.branch.name} diakhiri.`));
}
