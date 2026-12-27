import "server-only";

import { prisma } from "./db";
import type { AccessContext } from "./access";

export type Stage = { key: string; label: string };
export type WorkflowStageKind = "lead" | "admission" | "registration";

export type WorkflowConfig = {
  leadStages: Stage[];
  admissionStages: Stage[];
  registrationStages: Stage[];
  requireApproval: boolean;
  autoCreateStudentOnEnroll: boolean;
};

export const DEFAULT_LEAD_STAGES: Stage[] = [
  { key: "new", label: "Baru" },
  { key: "contacted", label: "Dihubungi" },
  { key: "trial", label: "Trial" },
  { key: "qualified", label: "Terkualifikasi" },
  { key: "lost", label: "Batal" },
];

export const DEFAULT_ADMISSION_STAGES: Stage[] = [
  { key: "draft", label: "Draft" },
  { key: "submitted", label: "Diajukan" },
  { key: "approved", label: "Disetujui" },
  { key: "rejected", label: "Ditolak" },
];

export const DEFAULT_REGISTRATION_STAGES: Stage[] = [
  { key: "pending", label: "Menunggu" },
  { key: "verified", label: "Terverifikasi" },
  { key: "enrolled", label: "Terdaftar" },
  { key: "canceled", label: "Batal" },
];

export const DEFAULT_WORKFLOW_CONFIG: WorkflowConfig = {
  leadStages: DEFAULT_LEAD_STAGES,
  admissionStages: DEFAULT_ADMISSION_STAGES,
  registrationStages: DEFAULT_REGISTRATION_STAGES,
  requireApproval: true,
  autoCreateStudentOnEnroll: true,
};

export function parseStages(raw: unknown, fallback: Stage[]): Stage[] {
  if (typeof raw !== "string") return fallback;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return fallback;
    const stages = parsed
      .filter((s): s is Stage => Boolean(s) && typeof s.key === "string" && typeof s.label === "string")
      .map((s) => ({ key: s.key.trim(), label: s.label.trim() }))
      .filter((s) => s.key && s.label);
    return stages.length ? stages : fallback;
  } catch {
    return fallback;
  }
}

export function parseWorkflowConfig(row: {
  leadStages: string;
  admissionStages: string;
  registrationStages: string;
  requireApproval: boolean;
  autoCreateStudentOnEnroll: boolean;
}): WorkflowConfig {
  return {
    leadStages: parseStages(row.leadStages, DEFAULT_LEAD_STAGES),
    admissionStages: parseStages(row.admissionStages, DEFAULT_ADMISSION_STAGES),
    registrationStages: parseStages(row.registrationStages, DEFAULT_REGISTRATION_STAGES),
    requireApproval: row.requireApproval,
    autoCreateStudentOnEnroll: row.autoCreateStudentOnEnroll,
  };
}

export async function ensureWorkflowConfig(tenantId: string): Promise<WorkflowConfig> {
  const existing = await prisma.tenantWorkflowConfig.findUnique({ where: { tenantId } });
  if (existing) return parseWorkflowConfig(existing);
  const created = await prisma.tenantWorkflowConfig.create({
    data: {
      tenantId,
      leadStages: JSON.stringify(DEFAULT_LEAD_STAGES),
      admissionStages: JSON.stringify(DEFAULT_ADMISSION_STAGES),
      registrationStages: JSON.stringify(DEFAULT_REGISTRATION_STAGES),
      requireApproval: DEFAULT_WORKFLOW_CONFIG.requireApproval,
      autoCreateStudentOnEnroll: DEFAULT_WORKFLOW_CONFIG.autoCreateStudentOnEnroll,
    },
  });
  return parseWorkflowConfig(created);
}

export async function getWorkflowConfig(tenantId: string): Promise<WorkflowConfig> {
  return ensureWorkflowConfig(tenantId);
}

export function stageLabel(stages: Stage[], key: string | null | undefined): string {
  return stages.find((s) => s.key === key)?.label ?? key ?? "-";
}

export function stageClass(key: string | null | undefined): string {
  if (!key) return "bg-slate-100 text-slate-600";
  if (["new", "draft", "pending", "lost", "rejected", "canceled"].includes(key)) {
    return key === "new" ? "bg-sky-100 text-sky-700" : "bg-slate-100 text-slate-600";
  }
  if (["contacted", "submitted", "verified"].includes(key)) return "bg-amber-100 text-amber-800";
  if (["trial", "qualified"].includes(key)) return "bg-violet-100 text-violet-700";
  if (["enrolled", "approved"].includes(key)) return "bg-emerald-100 text-emerald-800";
  return "bg-teal-100 text-teal-800";
}

export async function recordAdmissionEvent(input: {
  tenantId: string;
  leadId: string;
  stage: WorkflowStageKind;
  fromStatus: string | null;
  toStatus: string;
  note?: string | null;
  actorId?: string | null;
}) {
  await prisma.admissionEvent.create({ data: input });
}

export async function writeAdmissionAudit(input: {
  tenantId: string;
  actorId: string;
  action: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
}) {
  await prisma.auditLog.create({
    data: {
      tenantId: input.tenantId,
      actorId: input.actorId,
      action: input.action,
      entityType: "admissionLead",
      entityId: input.entityId,
      beforeJson: input.before === undefined ? undefined : JSON.stringify(input.before),
      afterJson: input.after === undefined ? undefined : JSON.stringify(input.after),
    },
  });
}

/** Mengubah prospek menjadi siswa secara idempoten, sekaligus mencatat event & audit. */
export async function enrollLeadAsStudent(
  context: AccessContext,
  leadId: string,
  registrationStage = "enrolled",
) {
  return prisma.$transaction(async (tx) => {
    const lead = await tx.admissionLead.findFirst({
      where: { id: leadId, tenantId: context.tenantId },
    });
    if (!lead || lead.convertedStudentId) return null;

    let studentCode: string | null = null;
    if (lead.code) {
      const existing = await tx.student.findFirst({
        where: { tenantId: context.tenantId, code: lead.code },
        select: { id: true },
      });
      if (!existing) studentCode = lead.code;
    }
    const student = await tx.student.create({
      data: {
        tenantId: context.tenantId,
        branchId: lead.branchId,
        code: studentCode,
        name: lead.name,
        school: lead.school,
        level: lead.level,
        phone: lead.phone,
        parentName: null,
        status: "active",
      },
    });
    const now = new Date();
    await tx.admissionLead.update({
      where: { id: lead.id },
      data: {
        status: "enrolled",
        applicationStatus: lead.applicationStatus === "draft" ? "approved" : lead.applicationStatus,
        registrationStatus: registrationStage,
        registeredAt: lead.registeredAt ?? now,
        convertedStudentId: student.id,
      },
    });
    await tx.admissionEvent.create({
      data: {
        tenantId: context.tenantId,
        leadId: lead.id,
        stage: "registration",
        fromStatus: lead.registrationStatus,
        toStatus: registrationStage,
        note: "Pendaftaran selesai; siswa dibuat otomatis",
        actorId: context.userId,
      },
    });
    await tx.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "admission.convert",
        entityType: "admissionLead",
        entityId: lead.id,
        beforeJson: JSON.stringify({ registrationStatus: lead.registrationStatus }),
        afterJson: JSON.stringify({ studentId: student.id, registrationStatus: registrationStage }),
      },
    });
    return student;
  });
}
