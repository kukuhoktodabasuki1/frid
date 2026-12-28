"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { canAccessStudent, type AccessContext } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";

function feedback(studentId: string, kind: "ok" | "error", message: string) {
  return `/students/${studentId}?${new URLSearchParams({ [kind]: message }).toString()}`;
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

async function requireStudent(context: AccessContext, studentId: string) {
  const student = await prisma.student.findFirst({ where: { id: studentId, tenantId: context.tenantId } });
  if (!student) redirect("/students");
  if (!(await canAccessStudent(context, student.id, "view"))) deny();
  return student;
}

export async function updateStudentProfile(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_STUDENT_UPDATE);
  const student = await requireStudent(context, text(formData, "id"));
  const name = text(formData, "name") || student.name;
  const dob = text(formData, "dateOfBirth");

  const data = {
    name,
    school: optional(formData, "school"),
    level: optional(formData, "level"),
    phone: optional(formData, "phone"),
    parentName: optional(formData, "parentName"),
    gender: optional(formData, "gender"),
    dateOfBirth: dob ? new Date(`${dob}T00:00:00.000Z`) : null,
    addressLine: optional(formData, "addressLine"),
    city: optional(formData, "city"),
    province: optional(formData, "province"),
    postalCode: optional(formData, "postalCode"),
    email: optional(formData, "email"),
    photoUrl: optional(formData, "photoUrl"),
  };

  await prisma.$transaction([
    prisma.student.update({ where: { id: student.id }, data }),
    prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "student.profile_update",
        entityType: "student",
        entityId: student.id,
        beforeJson: JSON.stringify({ name: student.name, school: student.school, level: student.level }),
        afterJson: JSON.stringify({ name, school: data.school, level: data.level }),
      },
    }),
  ]);
  revalidatePath("/students");
  revalidatePath(`/students/${student.id}`);
  redirect(feedback(student.id, "ok", "Profil siswa diperbarui."));
}

export async function addStudentNote(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_STUDENT_UPDATE);
  const student = await requireStudent(context, text(formData, "id"));
  const note = text(formData, "note");
  if (!note) redirect(feedback(student.id, "error", "Catatan tidak boleh kosong."));

  const created = await prisma.studentNote.create({
    data: { tenantId: context.tenantId, studentId: student.id, note, authorId: context.userId },
  });
  await prisma.auditLog.create({
    data: {
      tenantId: context.tenantId,
      actorId: context.userId,
      action: "student.note_add",
      entityType: "studentNote",
      entityId: created.id,
      afterJson: JSON.stringify({ studentId: student.id }),
    },
  });
  revalidatePath(`/students/${student.id}`);
  redirect(feedback(student.id, "ok", "Catatan ditambahkan."));
}

export async function deleteStudentNote(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_STUDENT_UPDATE);
  const student = await requireStudent(context, text(formData, "studentId"));
  const id = text(formData, "id");
  const note = await prisma.studentNote.findFirst({ where: { id, tenantId: context.tenantId, studentId: student.id } });
  if (!note) redirect(feedback(student.id, "error", "Catatan tidak ditemukan."));
  await prisma.studentNote.delete({ where: { id: note.id } });
  revalidatePath(`/students/${student.id}`);
  redirect(feedback(student.id, "ok", "Catatan dihapus."));
}

export async function addStudentDocument(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_STUDENT_UPDATE);
  const student = await requireStudent(context, text(formData, "id"));
  const fileName = text(formData, "fileName");
  const fileUrl = text(formData, "fileUrl");
  if (!fileName || !fileUrl) redirect(feedback(student.id, "error", "Nama file dan URL wajib diisi."));

  const created = await prisma.studentDocument.create({
    data: {
      tenantId: context.tenantId,
      studentId: student.id,
      type: text(formData, "type") || "OTHER",
      fileName,
      fileUrl,
      mimeType: optional(formData, "mimeType"),
      uploadedBy: context.userId,
    },
  });
  await prisma.auditLog.create({
    data: {
      tenantId: context.tenantId,
      actorId: context.userId,
      action: "student.document_add",
      entityType: "studentDocument",
      entityId: created.id,
      afterJson: JSON.stringify({ studentId: student.id, fileName }),
    },
  });
  revalidatePath(`/students/${student.id}`);
  redirect(feedback(student.id, "ok", "Dokumen ditambahkan."));
}

export async function deleteStudentDocument(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_STUDENT_UPDATE);
  const student = await requireStudent(context, text(formData, "studentId"));
  const id = text(formData, "id");
  const document = await prisma.studentDocument.findFirst({
    where: { id, tenantId: context.tenantId, studentId: student.id },
  });
  if (!document) redirect(feedback(student.id, "error", "Dokumen tidak ditemukan."));
  await prisma.studentDocument.delete({ where: { id: document.id } });
  revalidatePath(`/students/${student.id}`);
  redirect(feedback(student.id, "ok", "Dokumen dihapus."));
}

export async function updateGuardian(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_GUARDIAN_UPDATE);
  const student = await requireStudent(context, text(formData, "studentId"));
  const id = text(formData, "id");
  const link = await prisma.studentGuardian.findFirst({
    where: { studentId: student.id, guardianId: id, tenantId: context.tenantId },
  });
  if (!link) redirect(feedback(student.id, "error", "Wali tidak tertaut ke siswa ini."));

  const guardian = await prisma.guardian.findFirst({ where: { id, tenantId: context.tenantId } });
  if (!guardian) redirect(feedback(student.id, "error", "Wali tidak ditemukan."));
  const name = text(formData, "name") || guardian.name;

  await prisma.$transaction([
    prisma.guardian.update({
      where: { id: guardian.id },
      data: {
        name,
        phone: optional(formData, "phone"),
        email: optional(formData, "email"),
        whatsapp: optional(formData, "whatsapp"),
        addressLine: optional(formData, "addressLine"),
        city: optional(formData, "city"),
        isEmergencyContact: formData.get("isEmergencyContact") === "1",
      },
    }),
    prisma.studentGuardian.update({
      where: { id: link.id },
      data: {
        relation: text(formData, "relation") || link.relation,
        isPrimary: formData.get("isPrimary") === "1",
      },
    }),
    prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "guardian.update",
        entityType: "guardian",
        entityId: guardian.id,
        beforeJson: JSON.stringify({ name: guardian.name, phone: guardian.phone }),
        afterJson: JSON.stringify({ name }),
      },
    }),
  ]);
  revalidatePath(`/students/${student.id}`);
  redirect(feedback(student.id, "ok", `Data wali ${name} diperbarui.`));
}
