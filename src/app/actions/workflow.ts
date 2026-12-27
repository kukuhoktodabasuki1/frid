"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isBranchWide, isTenantWide, type AccessContext } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import {
  DEFAULT_ADMISSION_STAGES,
  DEFAULT_LEAD_STAGES,
  DEFAULT_REGISTRATION_STAGES,
  enrollLeadAsStudent,
  ensureWorkflowConfig,
  recordAdmissionEvent,
  writeAdmissionAudit,
  type Stage,
} from "@/lib/workflow";

function clean(value: FormDataEntryValue | null) {
  return String(value || "").trim();
}

function toDate(value: string): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function workflowUrl(kind: "ok" | "error", message: string, path = "/admissions") {
  return `${path}?${new URLSearchParams({ [kind]: message }).toString()}`;
}

async function findAccessibleLead(context: AccessContext, id: string) {
  const lead = await prisma.admissionLead.findFirst({
    where: { id, tenantId: context.tenantId },
  });
  if (!lead) return null;
  if (!isTenantWide(context) && lead.branchId && !context.branchIds.includes(lead.branchId)) return null;
  return lead;
}

function parseStageInput(raw: string, fallback: Stage[]): Stage[] | null {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return fallback;
  const stages: Stage[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const match = line.match(/^([a-zA-Z0-9_]+)\s*[|:=]\s*(.+)$/);
    if (!match) return null;
    const key = match[1].toLowerCase();
    const label = match[2].trim();
    if (!/^[a-z0-9_]{2,30}$/.test(key) || !label || label.length > 60 || seen.has(key)) return null;
    seen.add(key);
    stages.push({ key, label });
  }
  return stages.length >= 2 ? stages : null;
}

export async function saveWorkflowConfig(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_SETTINGS_UPDATE);
  if (!isBranchWide(context)) redirect("/dashboard?error=forbidden");

  const leadStages = parseStageInput(clean(formData.get("leadStages")), DEFAULT_LEAD_STAGES);
  const admissionStages = parseStageInput(clean(formData.get("admissionStages")), DEFAULT_ADMISSION_STAGES);
  const registrationStages = parseStageInput(clean(formData.get("registrationStages")), DEFAULT_REGISTRATION_STAGES);
  if (!leadStages || !admissionStages || !registrationStages) {
    redirect(workflowUrl("error", "Format tahapan tidak valid. Gunakan satu baris per tahap: kunci|Label (minimal 2 tahap, kunci unik).", "/admin/workflows"));
  }

  const before = await ensureWorkflowConfig(context.tenantId);
  const next = {
    leadStages,
    admissionStages,
    registrationStages,
    requireApproval: formData.get("requireApproval") === "on",
    autoCreateStudentOnEnroll: formData.get("autoCreateStudentOnEnroll") === "on",
  };
  await prisma.tenantWorkflowConfig.upsert({
    where: { tenantId: context.tenantId },
    update: {
      leadStages: JSON.stringify(next.leadStages),
      admissionStages: JSON.stringify(next.admissionStages),
      registrationStages: JSON.stringify(next.registrationStages),
      requireApproval: next.requireApproval,
      autoCreateStudentOnEnroll: next.autoCreateStudentOnEnroll,
    },
    create: {
      tenantId: context.tenantId,
      leadStages: JSON.stringify(next.leadStages),
      admissionStages: JSON.stringify(next.admissionStages),
      registrationStages: JSON.stringify(next.registrationStages),
      requireApproval: next.requireApproval,
      autoCreateStudentOnEnroll: next.autoCreateStudentOnEnroll,
    },
  });
  await prisma.auditLog.create({
    data: {
      tenantId: context.tenantId,
      actorId: context.userId,
      action: "workflow.config_update",
      entityType: "tenantWorkflowConfig",
      entityId: context.tenantId,
      beforeJson: JSON.stringify(before),
      afterJson: JSON.stringify(next),
    },
  });
  revalidatePath("/admin/workflows");
  revalidatePath("/admissions");
  redirect(workflowUrl("ok", "Konfigurasi Lead Management, Admission Management, dan Registration Workflow tersimpan.", "/admin/workflows"));
}

export async function updateLeadManagement(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_LEAD_UPDATE);
  if (!isBranchWide(context)) redirect("/dashboard?error=forbidden");
  const id = clean(formData.get("id"));
  const lead = await findAccessibleLead(context, id);
  if (!lead) return;

  const config = await ensureWorkflowConfig(context.tenantId);
  const status = clean(formData.get("status")) || lead.status;
  if (!config.leadStages.some((s) => s.key === status)) {
    redirect(workflowUrl("error", "Tahap Lead Management tidak dikenali.", "/admissions"));
  }
  const assignedToId = clean(formData.get("assignedToId")) || null;
  if (assignedToId) {
    const assigned = await prisma.user.findFirst({ where: { id: assignedToId, tenantId: context.tenantId } });
    if (!assigned) redirect(workflowUrl("error", "PIC tidak ditemukan.", "/admissions"));
  }

  const next = {
    status,
    assignedToId,
    sourceDetail: clean(formData.get("sourceDetail")) || null,
    followUpAt: toDate(clean(formData.get("followUpAt"))),
    trialAt: toDate(clean(formData.get("trialAt"))),
    notes: clean(formData.get("notes")) || null,
  };
  await prisma.admissionLead.update({ where: { id: lead.id }, data: next });
  await recordAdmissionEvent({
    tenantId: context.tenantId,
    leadId: lead.id,
    stage: "lead",
    fromStatus: lead.status,
    toStatus: status,
    note: clean(formData.get("eventNote")) || null,
    actorId: context.userId,
  });
  await writeAdmissionAudit({
    tenantId: context.tenantId,
    actorId: context.userId,
    action: "lead.update",
    entityId: lead.id,
    before: { status: lead.status, assignedToId: lead.assignedToId, followUpAt: lead.followUpAt },
    after: next,
  });
  revalidatePath("/admissions");
}

export async function updateAdmissionManagement(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_ADMISSION_UPDATE);
  if (!isBranchWide(context)) redirect("/dashboard?error=forbidden");
  const id = clean(formData.get("id"));
  const lead = await findAccessibleLead(context, id);
  if (!lead) return;

  const config = await ensureWorkflowConfig(context.tenantId);
  const applicationStatus = clean(formData.get("applicationStatus")) || lead.applicationStatus;
  if (!config.admissionStages.some((s) => s.key === applicationStatus)) {
    redirect(workflowUrl("error", "Tahap Admission Management tidak dikenali.", "/admissions"));
  }
  if (["approved", "rejected"].includes(applicationStatus) && !context.permissions.includes(PERMISSIONS.TENANT_ADMISSION_APPROVE)) {
    redirect(workflowUrl("error", "Anda tidak memiliki izin menyetujui/menolak pendaftaran.", "/admissions"));
  }
  if (["approved", "rejected"].includes(applicationStatus) && config.requireApproval && !context.permissions.includes(PERMISSIONS.TENANT_ADMISSION_APPROVE)) {
    redirect(workflowUrl("error", "Persetujuan diperlukan untuk tahap ini.", "/admissions"));
  }

  const decisionNote = clean(formData.get("decisionNote")) || null;
  const next = { applicationStatus, decisionNote };
  await prisma.admissionLead.update({ where: { id: lead.id }, data: next });
  if (lead.applicationStatus !== applicationStatus) {
    await recordAdmissionEvent({
      tenantId: context.tenantId,
      leadId: lead.id,
      stage: "admission",
      fromStatus: lead.applicationStatus,
      toStatus: applicationStatus,
      note: decisionNote,
      actorId: context.userId,
    });
  }
  await writeAdmissionAudit({
    tenantId: context.tenantId,
    actorId: context.userId,
    action: "admission.application_update",
    entityId: lead.id,
    before: { applicationStatus: lead.applicationStatus, decisionNote: lead.decisionNote },
    after: next,
  });
  revalidatePath("/admissions");
}

export async function updateRegistrationWorkflow(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_REGISTRATION_UPDATE);
  if (!isBranchWide(context)) redirect("/dashboard?error=forbidden");
  const id = clean(formData.get("id"));
  const lead = await findAccessibleLead(context, id);
  if (!lead || lead.convertedStudentId) return;

  const config = await ensureWorkflowConfig(context.tenantId);
  const registrationStatus = clean(formData.get("registrationStatus")) || lead.registrationStatus;
  if (!config.registrationStages.some((s) => s.key === registrationStatus)) {
    redirect(workflowUrl("error", "Tahap Registration Workflow tidak dikenali.", "/admissions"));
  }
  const completionKey = config.registrationStages[config.registrationStages.length - 1]?.key ?? "enrolled";
  const isCompletion = registrationStatus === "enrolled" || registrationStatus === completionKey;
  if (isCompletion && !context.permissions.includes(PERMISSIONS.TENANT_REGISTRATION_COMPLETE)) {
    redirect(workflowUrl("error", "Anda tidak memiliki izin menyelesaikan pendaftaran.", "/admissions"));
  }

  if (isCompletion && config.autoCreateStudentOnEnroll) {
    const student = await enrollLeadAsStudent(context, lead.id, registrationStatus);
    if (!student) return;
    revalidatePath("/admissions");
    revalidatePath("/students");
    return;
  }

  const now = new Date();
  const next = {
    registrationStatus,
    registeredAt: isCompletion ? lead.registeredAt ?? now : lead.registeredAt,
    status: isCompletion ? "enrolled" : lead.status,
  };
  await prisma.admissionLead.update({ where: { id: lead.id }, data: next });
  if (lead.registrationStatus !== registrationStatus) {
    await recordAdmissionEvent({
      tenantId: context.tenantId,
      leadId: lead.id,
      stage: "registration",
      fromStatus: lead.registrationStatus,
      toStatus: registrationStatus,
      note: clean(formData.get("registrationNote")) || null,
      actorId: context.userId,
    });
  }
  await writeAdmissionAudit({
    tenantId: context.tenantId,
    actorId: context.userId,
    action: "admission.registration_update",
    entityId: lead.id,
    before: { registrationStatus: lead.registrationStatus },
    after: next,
  });
  revalidatePath("/admissions");
}
