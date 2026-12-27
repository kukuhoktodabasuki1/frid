"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isBranchWide, isTenantWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";

const CODE_RE = /^[A-Z0-9][A-Z0-9._/-]{1,39}$/;
const RFID_RE = /^[A-Z0-9][A-Z0-9:_-]{3,63}$/;

function identifiersUrl(kind: "ok" | "error", message: string) {
  return `/admin/identifiers?${new URLSearchParams({ [kind]: message }).toString()}`;
}

function normalizeCode(raw: string | null): string | null {
  const code = String(raw || "").trim().toUpperCase().replace(/\s+/g, "");
  if (!code) return null;
  if (!CODE_RE.test(code)) {
    redirect(identifiersUrl("error", "Kode harus 2–40 karakter: huruf/angka awal, lalu huruf, angka, titik, garis, slash, atau underscore."));
  }
  return code;
}

function normalizeRfid(raw: string | null): string | null {
  const uid = String(raw || "").trim().toUpperCase().replace(/\s+/g, "");
  if (!uid) return null;
  if (!RFID_RE.test(uid)) {
    redirect(identifiersUrl("error", "UID RFID harus 4–64 karakter: huruf/angka awal, lalu huruf, angka, titik dua, garis, atau underscore."));
  }
  return uid;
}

export async function updateStudentCode(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_STUDENT_UPDATE);
  if (!isBranchWide(context)) redirect("/dashboard?error=forbidden");
  const id = String(formData.get("id") || "").trim();
  const code = normalizeCode(formData.get("code") as string | null);

  const student = await prisma.student.findFirst({ where: { id, tenantId: context.tenantId } });
  if (!student) redirect(identifiersUrl("error", "Siswa tidak ditemukan."));
  if (!isTenantWide(context) && student.branchId && !context.branchIds.includes(student.branchId)) {
    redirect("/dashboard?error=forbidden");
  }

  try {
    await prisma.student.update({ where: { id: student.id }, data: { code } });
    await prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "student.code_update",
        entityType: "student",
        entityId: student.id,
        beforeJson: JSON.stringify({ code: student.code }),
        afterJson: JSON.stringify({ code }),
      },
    });
  } catch (err) {
    if ((err as { code?: string })?.code === "P2002") {
      redirect(identifiersUrl("error", `Kode "${code}" sudah dipakai siswa lain di tenant ini.`));
    }
    throw err;
  }

  revalidatePath("/admin/identifiers");
  revalidatePath("/students");
  redirect(identifiersUrl("ok", `Kode siswa ${student.name} diperbarui menjadi ${code || "(kosong)"}.`));
}

export async function updateStudentRfid(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_STUDENT_UPDATE);
  if (!isBranchWide(context)) redirect("/dashboard?error=forbidden");
  const id = String(formData.get("id") || "").trim();
  const rfidUid = normalizeRfid(formData.get("rfidUid") as string | null);

  const student = await prisma.student.findFirst({ where: { id, tenantId: context.tenantId } });
  if (!student) redirect(identifiersUrl("error", "Siswa tidak ditemukan."));
  if (!isTenantWide(context) && student.branchId && !context.branchIds.includes(student.branchId)) {
    redirect("/dashboard?error=forbidden");
  }

  try {
    await prisma.student.update({ where: { id: student.id }, data: { rfidUid } });
    await prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "student.rfid_update",
        entityType: "student",
        entityId: student.id,
        beforeJson: JSON.stringify({ rfidUid: student.rfidUid }),
        afterJson: JSON.stringify({ rfidUid }),
      },
    });
  } catch (err) {
    if ((err as { code?: string })?.code === "P2002") {
      redirect(identifiersUrl("error", `UID kartu "${rfidUid}" sudah dipakai siswa lain di tenant ini.`));
    }
    throw err;
  }

  revalidatePath("/admin/identifiers");
  revalidatePath("/scan");
  redirect(identifiersUrl("ok", `Kartu RFID ${student.name} diperbarui menjadi ${rfidUid || "(kosong)"}.`));
}

export async function updateLeadCode(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_STUDENT_UPDATE);
  if (!isBranchWide(context)) redirect("/dashboard?error=forbidden");
  const id = String(formData.get("id") || "").trim();
  const code = normalizeCode(formData.get("code") as string | null);

  const lead = await prisma.admissionLead.findFirst({ where: { id, tenantId: context.tenantId } });
  if (!lead) redirect(identifiersUrl("error", "Prospek tidak ditemukan."));
  if (!isTenantWide(context) && lead.branchId && !context.branchIds.includes(lead.branchId)) {
    redirect("/dashboard?error=forbidden");
  }

  try {
    await prisma.admissionLead.update({ where: { id: lead.id }, data: { code } });
    await prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "admission.code_update",
        entityType: "admissionLead",
        entityId: lead.id,
        beforeJson: JSON.stringify({ code: lead.code }),
        afterJson: JSON.stringify({ code }),
      },
    });
  } catch (err) {
    if ((err as { code?: string })?.code === "P2002") {
      redirect(identifiersUrl("error", `Kode "${code}" sudah dipakai prospek lain di tenant ini.`));
    }
    throw err;
  }

  revalidatePath("/admin/identifiers");
  revalidatePath("/admissions");
  redirect(identifiersUrl("ok", `Kode prospek ${lead.name} diperbarui menjadi ${code || "(kosong)"}.`));
}
