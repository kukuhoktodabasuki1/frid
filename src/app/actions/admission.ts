"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isBranchWide, isTenantWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import { enrollLeadAsStudent, ensureWorkflowConfig, recordAdmissionEvent, writeAdmissionAudit } from "@/lib/workflow";

function clean(value: FormDataEntryValue | null) {
  return String(value || "").trim();
}

function toDate(value: string): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function createAdmissionLead(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_LEAD_CREATE);
  if (!isBranchWide(context)) redirect("/dashboard?error=forbidden");
  const name = clean(formData.get("name"));
  if (!name) return;
  const branchId = clean(formData.get("branchId")) || null;
  if (branchId && !isTenantWide(context) && !context.branchIds.includes(branchId)) return;
  const code = clean(formData.get("code")).toUpperCase().replace(/\s+/g, "") || null;
  if (code && !/^[A-Z0-9][A-Z0-9._/-]{1,39}$/.test(code)) {
    redirect("/admissions?error=" + encodeURIComponent("Kode prospek harus 2–40 karakter (huruf/angka awal)."));
  }
  const config = await ensureWorkflowConfig(context.tenantId);
  const status = clean(formData.get("status")) || config.leadStages[0]?.key || "new";
  if (!config.leadStages.some((s) => s.key === status)) {
    redirect("/admissions?error=" + encodeURIComponent("Tahap Lead Management tidak dikenali."));
  }
  const assignedToId = clean(formData.get("assignedToId")) || null;
  if (assignedToId) {
    const assigned = await prisma.user.findFirst({ where: { id: assignedToId, tenantId: context.tenantId } });
    if (!assigned) return;
  }

  try {
    const lead = await prisma.admissionLead.create({
      data: {
        tenantId: context.tenantId,
        branchId,
        code,
        name,
        phone: clean(formData.get("phone")) || null,
        email: clean(formData.get("email")) || null,
        school: clean(formData.get("school")) || null,
        level: clean(formData.get("level")) || null,
        source: clean(formData.get("source")) || null,
        sourceDetail: clean(formData.get("sourceDetail")) || null,
        status,
        assignedToId,
        followUpAt: toDate(clean(formData.get("followUpAt"))),
        notes: clean(formData.get("notes")) || null,
        applicationStatus: config.admissionStages[0]?.key ?? "draft",
        registrationStatus: config.registrationStages[0]?.key ?? "pending",
      },
    });
    await recordAdmissionEvent({
      tenantId: context.tenantId,
      leadId: lead.id,
      stage: "lead",
      fromStatus: null,
      toStatus: status,
      note: "Prospek masuk",
      actorId: context.userId,
    });
    await writeAdmissionAudit({
      tenantId: context.tenantId,
      actorId: context.userId,
      action: "admission.create",
      entityId: lead.id,
      after: { name, code, source: lead.source, status },
    });
  } catch (err) {
    if ((err as { code?: string })?.code === "P2002") {
      redirect("/admissions?error=" + encodeURIComponent(`Kode prospek "${code}" sudah dipakai.`));
    }
    throw err;
  }
  revalidatePath("/admissions");
}

export async function updateAdmissionLeadStatus(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_LEAD_UPDATE);
  if (!isBranchWide(context)) redirect("/dashboard?error=forbidden");
  const id = clean(formData.get("id"));
  const status = clean(formData.get("status"));
  const config = await ensureWorkflowConfig(context.tenantId);
  if (!id || !status || !config.leadStages.some((s) => s.key === status)) return;
  const existing = await prisma.admissionLead.findFirst({ where: { id, tenantId: context.tenantId } });
  if (!existing) return;
  if (!isTenantWide(context) && existing.branchId && !context.branchIds.includes(existing.branchId)) return;
  if (existing.status === status) return;

  await prisma.admissionLead.update({ where: { id }, data: { status } });
  await recordAdmissionEvent({
    tenantId: context.tenantId,
    leadId: id,
    stage: "lead",
    fromStatus: existing.status,
    toStatus: status,
    actorId: context.userId,
  });
  await writeAdmissionAudit({
    tenantId: context.tenantId,
    actorId: context.userId,
    action: "admission.status",
    entityId: id,
    before: { status: existing.status },
    after: { status },
  });
  revalidatePath("/admissions");
}

export async function convertLeadToStudent(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_REGISTRATION_COMPLETE);
  if (!isBranchWide(context)) redirect("/dashboard?error=forbidden");
  const id = clean(formData.get("id"));
  if (!id) return;
  const lead = await prisma.admissionLead.findFirst({ where: { id, tenantId: context.tenantId } });
  if (!lead || lead.convertedStudentId) return;
  if (!isTenantWide(context) && lead.branchId && !context.branchIds.includes(lead.branchId)) return;
  const config = await ensureWorkflowConfig(context.tenantId);
  const completionKey = config.registrationStages[config.registrationStages.length - 1]?.key ?? "enrolled";
  await enrollLeadAsStudent(context, lead.id, completionKey);
  revalidatePath("/admissions");
  revalidatePath("/students");
}
