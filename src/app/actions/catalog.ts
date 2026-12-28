"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isBranchWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";

const CODE_RE = /^[A-Z0-9][A-Z0-9._/-]{1,39}$/;

function feedback(kind: "ok" | "error", message: string) {
  return `/programs?${new URLSearchParams({ [kind]: message }).toString()}`;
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

export async function createProgram(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_PROGRAM_CREATE);
  if (!isBranchWide(context)) deny();
  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  if (!CODE_RE.test(code) || !name) {
    redirect(feedback("error", "Kode (huruf/angka) dan nama program wajib diisi."));
  }
  const curriculumId = optional(formData, "curriculumId");
  const academicPeriodId = optional(formData, "academicPeriodId");
  if (curriculumId) {
    const curriculum = await prisma.curriculum.findFirst({ where: { id: curriculumId, tenantId: context.tenantId } });
    if (!curriculum) redirect(feedback("error", "Kurikulum tidak ditemukan."));
  }
  if (academicPeriodId) {
    const period = await prisma.academicPeriod.findFirst({
      where: { id: academicPeriodId, academicYear: { tenantId: context.tenantId } },
    });
    if (!period) redirect(feedback("error", "Periode akademik tidak ditemukan."));
  }

  try {
    const program = await prisma.program.create({
      data: {
        tenantId: context.tenantId,
        code,
        name,
        description: optional(formData, "description"),
        educationLevel: optional(formData, "educationLevel"),
        targetAudience: optional(formData, "targetAudience"),
        curriculumId,
        academicPeriodId,
      },
    });
    await prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "program.create",
        entityType: "program",
        entityId: program.id,
        afterJson: JSON.stringify({ code, name }),
      },
    });
  } catch (error) {
    if ((error as { code?: string })?.code === "P2002") {
      redirect(feedback("error", `Kode program "${code}" sudah dipakai.`));
    }
    throw error;
  }
  revalidatePath("/programs");
  redirect(feedback("ok", `Program ${name} dibuat.`));
}

export async function changeProgramStatus(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_PROGRAM_UPDATE);
  if (!isBranchWide(context)) deny();
  const id = text(formData, "id");
  const status = text(formData, "status");
  if (!["DRAFT", "ACTIVE", "INACTIVE", "ARCHIVED"].includes(status)) {
    redirect(feedback("error", "Status program tidak valid."));
  }
  const program = await prisma.program.findFirst({ where: { id, tenantId: context.tenantId } });
  if (!program) redirect(feedback("error", "Program tidak ditemukan."));
  await prisma.$transaction([
    prisma.program.update({ where: { id: program.id }, data: { status } }),
    prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "program.status_change",
        entityType: "program",
        entityId: program.id,
        beforeJson: JSON.stringify({ status: program.status }),
        afterJson: JSON.stringify({ status }),
      },
    }),
  ]);
  revalidatePath("/programs");
  redirect(feedback("ok", `Status ${program.name} menjadi ${status}.`));
}

export async function createCourse(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_PROGRAM_CREATE);
  if (!isBranchWide(context)) deny();
  const programId = text(formData, "programId");
  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  const subjectId = optional(formData, "subjectId");
  if (!CODE_RE.test(code) || !name) {
    redirect(feedback("error", "Kode dan nama course wajib diisi."));
  }
  const program = await prisma.program.findFirst({ where: { id: programId, tenantId: context.tenantId } });
  if (!program) redirect(feedback("error", "Program tidak ditemukan."));
  if (subjectId) {
    const subject = await prisma.subject.findFirst({ where: { id: subjectId, tenantId: context.tenantId } });
    if (!subject) redirect(feedback("error", "Mapel tidak ditemukan."));
  }
  try {
    const course = await prisma.course.create({
      data: {
        programId,
        subjectId,
        code,
        name,
        description: optional(formData, "description"),
        durationMinutes: Number(formData.get("durationMinutes")) || null,
      },
    });
    await prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "course.create",
        entityType: "course",
        entityId: course.id,
        afterJson: JSON.stringify({ programId, code, name }),
      },
    });
  } catch (error) {
    if ((error as { code?: string })?.code === "P2002") {
      redirect(feedback("error", `Kode course "${code}" sudah ada di program ini.`));
    }
    throw error;
  }
  revalidatePath("/programs");
  redirect(feedback("ok", `Course ${name} ditambahkan ke ${program.name}.`));
}

export async function createCurriculum(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_PROGRAM_CREATE);
  if (!isBranchWide(context)) deny();
  const code = text(formData, "code").toUpperCase();
  const name = text(formData, "name");
  if (!CODE_RE.test(code) || !name) {
    redirect(feedback("error", "Kode dan nama kurikulum wajib diisi."));
  }
  try {
    const curriculum = await prisma.curriculum.create({
      data: { tenantId: context.tenantId, code, name, description: optional(formData, "description") },
    });
    await prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "curriculum.create",
        entityType: "curriculum",
        entityId: curriculum.id,
        afterJson: JSON.stringify({ code, name }),
      },
    });
  } catch (error) {
    if ((error as { code?: string })?.code === "P2002") {
      redirect(feedback("error", `Kode kurikulum "${code}" sudah dipakai.`));
    }
    throw error;
  }
  revalidatePath("/programs");
  redirect(feedback("ok", `Kurikulum ${name} dibuat.`));
}

export async function createCurriculumVersion(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_PROGRAM_UPDATE);
  if (!isBranchWide(context)) deny();
  const curriculumId = text(formData, "curriculumId");
  const curriculum = await prisma.curriculum.findFirst({ where: { id: curriculumId, tenantId: context.tenantId } });
  if (!curriculum) redirect(feedback("error", "Kurikulum tidak ditemukan."));

  const last = await prisma.curriculumVersion.findFirst({
    where: { curriculumId },
    orderBy: { version: "desc" },
  });
  const lines = (value: string) =>
    JSON.stringify(
      String(value || "")
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
    );

  const version = await prisma.curriculumVersion.create({
    data: {
      curriculumId,
      version: (last?.version ?? 0) + 1,
      objectives: lines(text(formData, "objectives")),
      topics: lines(text(formData, "topics")),
      createdBy: context.userId,
    },
  });
  await prisma.auditLog.create({
    data: {
      tenantId: context.tenantId,
      actorId: context.userId,
      action: "curriculum.version_create",
      entityType: "curriculumVersion",
      entityId: version.id,
      afterJson: JSON.stringify({ curriculumId, version: version.version }),
    },
  });
  revalidatePath("/programs");
  redirect(feedback("ok", `Versi ${version.version} untuk ${curriculum.name} dibuat (draft, terkunci).`));
}
