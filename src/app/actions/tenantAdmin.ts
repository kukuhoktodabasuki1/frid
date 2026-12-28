"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isBranchWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import { beginIdempotency, completeIdempotency, failIdempotency, hashRequest } from "@/lib/idempotency";
import { encodeConfigValue, maskConfigValue } from "@/lib/configCrypto";
import { TENANT_STATUS_TRANSITIONS } from "@/lib/tenantStatus";

const CONFIG_KEY_RE = /^[a-z0-9][a-z0-9._-]{1,63}$/;

function feedback(kind: "ok" | "error", message: string) {
  return `/admin/tenant?${new URLSearchParams({ [kind]: message }).toString()}`;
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

export async function changeTenantStatus(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_ORGANIZATION_UPDATE);
  if (!isBranchWide(context)) deny();
  const status = text(formData, "status");
  const reason = optional(formData, "reason");
  const reference = optional(formData, "reference");

  const tenant = await prisma.tenant.findUnique({ where: { id: context.tenantId } });
  if (!tenant) deny();
  const allowed = TENANT_STATUS_TRANSITIONS[tenant.status] ?? [];
  if (!allowed.includes(status)) {
    redirect(feedback("error", `Transisi ${tenant.status} → ${status || "(kosong)"} tidak diizinkan.`));
  }
  if ((status === "SUSPENDED" || status === "DEACTIVATED") && !reason) {
    redirect(feedback("error", "Alasan wajib diisi untuk suspend/deactivate."));
  }

  const idempotencyKey = text(formData, "idempotencyKey");
  let recordId: string | null = null;
  if (idempotencyKey) {
    const begin = await beginIdempotency({
      key: idempotencyKey,
      route: "tenant.status",
      actorId: context.userId,
      tenantId: context.tenantId,
      requestHash: hashRequest({ status, reason, reference }),
    });
    if (begin.replay) redirect(feedback(begin.status === "COMPLETED" ? "ok" : "error", begin.message));
    recordId = begin.recordId;
  }

  try {
    await prisma.$transaction(async (tx) => {
      const now = new Date();
      await tx.tenant.update({
        where: { id: tenant.id },
        data: {
          status,
          activatedAt: status === "ACTIVE" ? now : tenant.activatedAt,
          suspendedAt: status === "SUSPENDED" ? now : null,
          deactivatedAt: status === "DEACTIVATED" ? now : null,
          suspensionReason: status === "SUSPENDED" ? reason : null,
          deactivationReason: status === "DEACTIVATED" ? reason : null,
        },
      });
      await tx.tenantStatusHistory.create({
        data: {
          tenantId: context.tenantId,
          fromStatus: tenant.status,
          toStatus: status,
          reason,
          reference,
          actorId: context.userId,
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: context.tenantId,
          actorId: context.userId,
          action: "tenant.status_change",
          entityType: "tenant",
          entityId: tenant.id,
          beforeJson: JSON.stringify({ status: tenant.status }),
          afterJson: JSON.stringify({ status, reason, reference }),
        },
      });
    });
  } catch (error) {
    if (recordId) await failIdempotency(recordId, 500, String(error));
    throw error;
  }

  if (recordId) await completeIdempotency(recordId, 200, JSON.stringify({ status }));
  revalidatePath("/admin/tenant");
  revalidatePath("/organization");
  redirect(feedback("ok", `Status tenant menjadi ${status}.`));
}

export async function upsertTenantConfig(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_SETTINGS_UPDATE);
  if (!isBranchWide(context)) deny();
  const key = text(formData, "key").toLowerCase();
  const rawValue = String(formData.get("value") ?? "").trim();
  const isSecret = formData.get("isSecret") === "1";
  const reason = optional(formData, "reason");

  if (!CONFIG_KEY_RE.test(key)) {
    redirect(feedback("error", "Key harus 2–64 karakter: huruf kecil/angka, lalu huruf kecil, angka, titik, garis bawah, atau strip."));
  }
  if (!rawValue) redirect(feedback("error", "Nilai konfigurasi wajib diisi."));

  const idempotencyKey = text(formData, "idempotencyKey");
  let recordId: string | null = null;
  if (idempotencyKey) {
    const begin = await beginIdempotency({
      key: idempotencyKey,
      route: "tenant.config.upsert",
      actorId: context.userId,
      tenantId: context.tenantId,
      requestHash: hashRequest({ key, rawValue, isSecret }),
    });
    if (begin.replay) redirect(feedback(begin.status === "COMPLETED" ? "ok" : "error", begin.message));
    recordId = begin.recordId;
  }

  const storedValue = encodeConfigValue(rawValue, isSecret);
  const newMasked = maskConfigValue(rawValue, isSecret);

  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.tenantConfig.findUnique({
        where: { tenantId_key: { tenantId: context.tenantId, key } },
      });
      const oldMasked = existing ? maskConfigValue(existing.value, existing.isSecret) : null;
      const saved = existing
        ? await tx.tenantConfig.update({
            where: { id: existing.id },
            data: { value: storedValue, isSecret, source: "OVERRIDE", version: { increment: 1 }, updatedBy: context.userId },
          })
        : await tx.tenantConfig.create({
            data: { tenantId: context.tenantId, key, value: storedValue, isSecret, updatedBy: context.userId },
          });
      await tx.tenantConfigHistory.create({
        data: {
          tenantId: context.tenantId,
          key,
          oldValueMasked: oldMasked,
          newValueMasked: newMasked,
          changedBy: context.userId,
          reason,
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: context.tenantId,
          actorId: context.userId,
          action: "tenant.config.update",
          entityType: "tenantConfig",
          entityId: saved.id,
          beforeJson: existing ? JSON.stringify({ key, value: oldMasked, version: existing.version }) : null,
          afterJson: JSON.stringify({ key, value: newMasked, version: saved.version, isSecret }),
        },
      });
    });
  } catch (error) {
    if (recordId) await failIdempotency(recordId, 500, String(error));
    throw error;
  }

  if (recordId) await completeIdempotency(recordId, 200, JSON.stringify({ key }));
  revalidatePath("/admin/tenant");
  redirect(feedback("ok", `Konfigurasi "${key}" disimpan.`));
}
