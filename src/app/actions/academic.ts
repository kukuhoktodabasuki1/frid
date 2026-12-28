"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isBranchWide, isTenantWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";

function feedback(base: string, kind: "ok" | "error", message: string) {
  return `${base}?${new URLSearchParams({ [kind]: message }).toString()}`;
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

function dateOnly(value: FormDataEntryValue | null) {
  const raw = String(value || "");
  return raw ? new Date(`${raw}T00:00:00.000Z`) : null;
}

function jakartaDateTime(value: FormDataEntryValue | null) {
  const raw = String(value || "");
  if (!raw) return null;
  return new Date(raw.length === 16 ? `${raw}:00+07:00` : raw);
}

async function requireClassroom(id: string, tenantId: string) {
  return prisma.classroom.findFirst({ where: { id, tenantId }, include: { branch: true } });
}

// ---------------------------------------------------------------------------
// Ruang kelas & jadwal
// ---------------------------------------------------------------------------

export async function createClassroom(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_CLASS_CREATE);
  if (!isBranchWide(context)) deny();
  const branchId = text(formData, "branchId");
  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  if (!branchId || !code || !name) {
    redirect(feedback("/admin/classrooms", "error", "Cabang, kode, dan nama ruang wajib diisi."));
  }
  if (!isTenantWide(context) && !context.branchIds.includes(branchId)) deny();
  const branch = await prisma.branch.findFirst({ where: { id: branchId, tenantId: context.tenantId } });
  if (!branch) redirect(feedback("/admin/classrooms", "error", "Cabang tidak ditemukan."));

  try {
    const classroom = await prisma.classroom.create({
      data: {
        tenantId: context.tenantId,
        branchId,
        code,
        name,
        type: optional(formData, "type"),
        capacity: Math.max(1, Number(formData.get("capacity") || 10)),
        building: optional(formData, "building"),
        floor: optional(formData, "floor"),
        locationLabel: optional(formData, "locationLabel"),
        locationNote: optional(formData, "locationNote"),
        createdBy: context.userId,
        updatedBy: context.userId,
      },
    });
    await prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "classroom.create",
        entityType: "classroom",
        entityId: classroom.id,
        afterJson: JSON.stringify({ code, name, branchId }),
      },
    });
  } catch (error) {
    if ((error as { code?: string })?.code === "P2002") {
      redirect(feedback("/admin/classrooms", "error", `Kode ruang "${code}" sudah dipakai di cabang ini.`));
    }
    throw error;
  }
  revalidatePath("/admin/classrooms");
  redirect(feedback("/admin/classrooms", "ok", `${name} ditambahkan.`));
}

export async function changeClassroomStatus(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_CLASS_UPDATE);
  const id = text(formData, "id");
  const status = text(formData, "status");
  const reason = optional(formData, "statusReason");
  if (!["AVAILABLE", "MAINTENANCE", "INACTIVE"].includes(status)) {
    redirect(feedback("/admin/classrooms", "error", "Status ruang tidak valid."));
  }
  const classroom = await requireClassroom(id, context.tenantId);
  if (!classroom) redirect(feedback("/admin/classrooms", "error", "Ruang tidak ditemukan."));
  if (!isTenantWide(context) && !context.branchIds.includes(classroom.branchId)) deny();

  await prisma.$transaction([
    prisma.classroom.update({ where: { id: classroom.id }, data: { status, statusReason: reason, updatedBy: context.userId } }),
    prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "classroom.status_change",
        entityType: "classroom",
        entityId: classroom.id,
        beforeJson: JSON.stringify({ status: classroom.status }),
        afterJson: JSON.stringify({ status, reason }),
      },
    }),
  ]);
  revalidatePath("/admin/classrooms");
  redirect(feedback("/admin/classrooms", "ok", `Status ${classroom.name} menjadi ${status}.`));
}

export async function createClassroomSchedule(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_SCHEDULE_CREATE);
  const classroomId = text(formData, "classroomId");
  const title = text(formData, "title");
  const startAt = jakartaDateTime(formData.get("startAt"));
  const endAt = jakartaDateTime(formData.get("endAt"));
  if (!title || !startAt || !endAt || endAt <= startAt) {
    redirect(feedback("/admin/classrooms", "error", "Judul dan rentang waktu jadwal tidak valid."));
  }
  const classroom = await requireClassroom(classroomId, context.tenantId);
  if (!classroom) redirect(feedback("/admin/classrooms", "error", "Ruang tidak ditemukan."));
  if (!isTenantWide(context) && !context.branchIds.includes(classroom.branchId)) deny();

  const overlap = await prisma.classroomSchedule.findFirst({
    where: { classroomId, status: "ACTIVE", startAt: { lt: endAt }, endAt: { gt: startAt } },
  });
  if (overlap) {
    redirect(feedback("/admin/classrooms", "error", `Bentrok dengan jadwal "${overlap.title}" pada ${overlap.startAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}.`));
  }

  const schedule = await prisma.classroomSchedule.create({
    data: {
      classroomId,
      title,
      description: optional(formData, "description"),
      startAt,
      endAt,
      bookedBy: context.userId,
      createdBy: context.userId,
      updatedBy: context.userId,
    },
  });
  await prisma.auditLog.create({
    data: {
      tenantId: context.tenantId,
      actorId: context.userId,
      action: "classroom.schedule_create",
      entityType: "classroomSchedule",
      entityId: schedule.id,
      afterJson: JSON.stringify({ classroomId, title, startAt, endAt }),
    },
  });
  revalidatePath("/admin/classrooms");
  redirect(feedback("/admin/classrooms", "ok", `Jadwal "${title}" ditambahkan di ${classroom.name}.`));
}

export async function cancelClassroomSchedule(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_SCHEDULE_UPDATE);
  const id = text(formData, "id");
  const reason = optional(formData, "reason");
  const schedule = await prisma.classroomSchedule.findFirst({
    where: { id, classroom: { tenantId: context.tenantId } },
    include: { classroom: true },
  });
  if (!schedule) redirect(feedback("/admin/classrooms", "error", "Jadwal tidak ditemukan."));
  if (!isTenantWide(context) && !context.branchIds.includes(schedule.classroom.branchId)) deny();

  await prisma.$transaction([
    prisma.classroomSchedule.update({
      where: { id: schedule.id },
      data: { status: "CANCELLED", cancelledReason: reason, updatedBy: context.userId },
    }),
    prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "classroom.schedule_cancel",
        entityType: "classroomSchedule",
        entityId: schedule.id,
        beforeJson: JSON.stringify({ status: schedule.status }),
        afterJson: JSON.stringify({ status: "CANCELLED", reason }),
      },
    }),
  ]);
  revalidatePath("/admin/classrooms");
  redirect(feedback("/admin/classrooms", "ok", `Jadwal "${schedule.title}" dibatalkan.`));
}

// ---------------------------------------------------------------------------
// Konfigurasi akademik
// ---------------------------------------------------------------------------

export async function createAcademicYear(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_PROGRAM_CREATE);
  if (!isBranchWide(context)) deny();
  const name = text(formData, "name");
  const startDate = dateOnly(formData.get("startDate"));
  const endDate = dateOnly(formData.get("endDate"));
  if (!name || !startDate || !endDate || endDate <= startDate) {
    redirect(feedback("/academic", "error", "Nama dan rentang tanggal tahun ajaran tidak valid."));
  }
  try {
    const year = await prisma.academicYear.create({
      data: { tenantId: context.tenantId, name, startDate, endDate, createdBy: context.userId, updatedBy: context.userId },
    });
    await prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "academic_year.create",
        entityType: "academicYear",
        entityId: year.id,
        afterJson: JSON.stringify({ name, startDate, endDate }),
      },
    });
  } catch (error) {
    if ((error as { code?: string })?.code === "P2002") {
      redirect(feedback("/academic", "error", `Tahun ajaran "${name}" sudah ada.`));
    }
    throw error;
  }
  revalidatePath("/academic");
  redirect(feedback("/academic", "ok", `Tahun ajaran ${name} dibuat.`));
}

export async function changeAcademicYearStatus(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_PROGRAM_UPDATE);
  if (!isBranchWide(context)) deny();
  const id = text(formData, "id");
  const status = text(formData, "status");
  if (!["PLANNED", "ACTIVE", "ARCHIVED"].includes(status)) {
    redirect(feedback("/academic", "error", "Status tahun ajaran tidak valid."));
  }
  const year = await prisma.academicYear.findFirst({ where: { id, tenantId: context.tenantId } });
  if (!year) redirect(feedback("/academic", "error", "Tahun ajaran tidak ditemukan."));

  await prisma.$transaction([
    prisma.academicYear.update({ where: { id: year.id }, data: { status, updatedBy: context.userId } }),
    prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "academic_year.status_change",
        entityType: "academicYear",
        entityId: year.id,
        beforeJson: JSON.stringify({ status: year.status }),
        afterJson: JSON.stringify({ status }),
      },
    }),
  ]);
  revalidatePath("/academic");
  redirect(feedback("/academic", "ok", `Status ${year.name} menjadi ${status}.`));
}

export async function createAcademicPeriod(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_PROGRAM_CREATE);
  if (!isBranchWide(context)) deny();
  const academicYearId = text(formData, "academicYearId");
  const name = text(formData, "name");
  const kind = text(formData, "kind") || "SEMESTER";
  const startDate = dateOnly(formData.get("startDate"));
  const endDate = dateOnly(formData.get("endDate"));
  const year = await prisma.academicYear.findFirst({ where: { id: academicYearId, tenantId: context.tenantId } });
  if (!year || !name || !startDate || !endDate || endDate <= startDate) {
    redirect(feedback("/academic", "error", "Data periode tidak valid."));
  }
  try {
    const period = await prisma.academicPeriod.create({
      data: { academicYearId, name, kind, startDate, endDate, createdBy: context.userId, updatedBy: context.userId },
    });
    await prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "academic_period.create",
        entityType: "academicPeriod",
        entityId: period.id,
        afterJson: JSON.stringify({ academicYearId, name, kind, startDate, endDate }),
      },
    });
  } catch (error) {
    if ((error as { code?: string })?.code === "P2002") {
      redirect(feedback("/academic", "error", `Periode "${name}" sudah ada di tahun ajaran itu.`));
    }
    throw error;
  }
  revalidatePath("/academic");
  redirect(feedback("/academic", "ok", `Periode ${name} ditambahkan ke ${year.name}.`));
}

export async function changeAcademicPeriodStatus(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_PROGRAM_UPDATE);
  if (!isBranchWide(context)) deny();
  const id = text(formData, "id");
  const status = text(formData, "status");
  if (!["PLANNED", "ACTIVE", "CLOSED"].includes(status)) {
    redirect(feedback("/academic", "error", "Status periode tidak valid."));
  }
  const period = await prisma.academicPeriod.findFirst({
    where: { id, academicYear: { tenantId: context.tenantId } },
    include: { academicYear: true },
  });
  if (!period) redirect(feedback("/academic", "error", "Periode tidak ditemukan."));
  await prisma.$transaction([
    prisma.academicPeriod.update({ where: { id: period.id }, data: { status, updatedBy: context.userId } }),
    prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "academic_period.status_change",
        entityType: "academicPeriod",
        entityId: period.id,
        beforeJson: JSON.stringify({ status: period.status }),
        afterJson: JSON.stringify({ status }),
      },
    }),
  ]);
  revalidatePath("/academic");
  redirect(feedback("/academic", "ok", `Status periode ${period.name} menjadi ${status}.`));
}

export async function createHoliday(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_SETTINGS_UPDATE);
  if (!isBranchWide(context)) deny();
  const name = text(formData, "name");
  const startDate = dateOnly(formData.get("startDate"));
  const endDate = dateOnly(formData.get("endDate")) || startDate;
  const branchId = optional(formData, "branchId");
  const scope = branchId ? "BRANCH" : "ORGANIZATION";
  if (!name || !startDate || !endDate || endDate < startDate) {
    redirect(feedback("/academic", "error", "Nama dan tanggal hari libur tidak valid."));
  }
  if (branchId) {
    const branch = await prisma.branch.findFirst({ where: { id: branchId, tenantId: context.tenantId } });
    if (!branch) redirect(feedback("/academic", "error", "Cabang tidak ditemukan."));
    if (!isTenantWide(context) && !context.branchIds.includes(branchId)) deny();
  }
  const holiday = await prisma.holiday.create({
    data: {
      tenantId: context.tenantId,
      branchId,
      scope,
      name,
      startDate,
      endDate,
      isRecurringYearly: formData.get("isRecurringYearly") === "1",
      note: optional(formData, "note"),
      createdBy: context.userId,
      updatedBy: context.userId,
    },
  });
  await prisma.auditLog.create({
    data: {
      tenantId: context.tenantId,
      actorId: context.userId,
      action: "holiday.create",
      entityType: "holiday",
      entityId: holiday.id,
      afterJson: JSON.stringify({ name, startDate, endDate, branchId }),
    },
  });
  revalidatePath("/academic");
  redirect(feedback("/academic", "ok", `Hari libur ${name} ditambahkan.`));
}

export async function deleteHoliday(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_SETTINGS_UPDATE);
  if (!isBranchWide(context)) deny();
  const id = text(formData, "id");
  const holiday = await prisma.holiday.findFirst({ where: { id, tenantId: context.tenantId } });
  if (!holiday) redirect(feedback("/academic", "error", "Hari libur tidak ditemukan."));
  if (holiday.branchId && !isTenantWide(context) && !context.branchIds.includes(holiday.branchId)) deny();
  await prisma.$transaction([
    prisma.holiday.delete({ where: { id: holiday.id } }),
    prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "holiday.delete",
        entityType: "holiday",
        entityId: holiday.id,
        beforeJson: JSON.stringify({ name: holiday.name, startDate: holiday.startDate, endDate: holiday.endDate }),
      },
    }),
  ]);
  revalidatePath("/academic");
  redirect(feedback("/academic", "ok", `Hari libur ${holiday.name} dihapus.`));
}

export async function upsertPolicy(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_SETTINGS_UPDATE);
  if (!isBranchWide(context)) deny();
  const key = text(formData, "key").toLowerCase().replace(/\s+/g, "_");
  const value = text(formData, "value");
  const reason = optional(formData, "reason");
  if (!key || !value) redirect(feedback("/academic", "error", "Key dan nilai kebijakan wajib diisi."));

  const existing = await prisma.organizationPolicy.findUnique({
    where: { tenantId_key: { tenantId: context.tenantId, key } },
  });
  await prisma.$transaction(async (tx) => {
    const policy = existing
      ? await tx.organizationPolicy.update({
          where: { id: existing.id },
          data: { value, version: { increment: 1 }, updatedBy: context.userId },
        })
      : await tx.organizationPolicy.create({
          data: { tenantId: context.tenantId, key, value, updatedBy: context.userId },
        });
    await tx.organizationPolicyHistory.create({
      data: {
        policyId: policy.id,
        tenantId: context.tenantId,
        key,
        oldValue: existing?.value ?? null,
        newValue: value,
        changedBy: context.userId,
        reason,
      },
    });
    await tx.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "organization_policy.upsert",
        entityType: "organizationPolicy",
        entityId: policy.id,
        beforeJson: existing ? JSON.stringify({ value: existing.value }) : null,
        afterJson: JSON.stringify({ key, value }),
      },
    });
  });
  revalidatePath("/academic");
  redirect(feedback("/academic", "ok", `Kebijakan "${key}" disimpan.`));
}
