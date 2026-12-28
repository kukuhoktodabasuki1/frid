"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isBranchWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";

const METRIC_KEY_RE = /^[a-z0-9][a-z0-9._-]{1,63}$/;
const ALERT_THRESHOLDS = [80, 100];

function feedback(kind: "ok" | "error", message: string) {
  return `/subscription?${new URLSearchParams({ [kind]: message }).toString()}`;
}

function text(formData: FormData, key: string) {
  return String(formData.get(key) || "").trim();
}

function deny(): never {
  redirect("/dashboard?error=forbidden");
}

function parseLimits(raw: string | null | undefined): Record<string, number> {
  try {
    const parsed = JSON.parse(raw || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return Object.fromEntries(
        Object.entries(parsed).filter((entry): entry is [string, number] => typeof entry[1] === "number"),
      );
    }
  } catch {
    // abaikan JSON rusak
  }
  return {};
}

function addCycle(date: Date, cycle: string) {
  const next = new Date(date);
  if (cycle === "YEARLY") next.setUTCFullYear(next.getUTCFullYear() + 1);
  else next.setUTCMonth(next.getUTCMonth() + 1);
  return next;
}

function fmtNumber(value: number) {
  return new Intl.NumberFormat("id-ID").format(value);
}

async function currentPeriod(tenantId: string) {
  const subscription = await prisma.tenantSubscription.findUnique({ where: { tenantId } });
  if (subscription) return { start: subscription.periodStart, end: subscription.periodEnd };
  const now = new Date();
  return {
    start: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
    end: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)),
  };
}

async function usageByMetric(tenantId: string, periodStart: Date, periodEnd: Date) {
  const rows = await prisma.tenantUsageMetric.findMany({ where: { tenantId, periodStart, periodEnd } });
  const usage: Record<string, number> = {};
  for (const row of rows) usage[row.metricKey] = Math.max(usage[row.metricKey] ?? 0, row.usedValue);
  return usage;
}

export async function changeSubscriptionPlan(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_SETTINGS_UPDATE);
  if (!isBranchWide(context)) deny();
  const planId = text(formData, "planId");
  const mode = text(formData, "mode") || "now";
  const plan = await prisma.subscriptionPlan.findFirst({ where: { id: planId, isActive: true } });
  if (!plan) redirect(feedback("error", "Plan tidak ditemukan."));

  const existing = await prisma.tenantSubscription.findUnique({ where: { tenantId: context.tenantId } });
  const limits = parseLimits(plan.limits);

  if (existing && mode === "period_end") {
    await prisma.$transaction([
      prisma.tenantSubscription.update({
        where: { id: existing.id },
        data: { pendingPlanId: plan.id, pendingChangeAt: existing.periodEnd },
      }),
      prisma.auditLog.create({
        data: {
          tenantId: context.tenantId,
          actorId: context.userId,
          action: "subscription.schedule_change",
          entityType: "tenantSubscription",
          entityId: existing.id,
          afterJson: JSON.stringify({ planId: plan.id, effectiveAt: existing.periodEnd }),
        },
      }),
    ]);
    revalidatePath("/subscription");
    redirect(feedback("ok", `Plan ${plan.name} dijadwalkan berlaku pada akhir periode.`));
  }

  if (existing) {
    const usage = await usageByMetric(context.tenantId, existing.periodStart, existing.periodEnd);
    const violation = Object.entries(usage).find(
      ([metric, used]) => typeof limits[metric] === "number" && used > limits[metric],
    );
    if (violation) {
      redirect(
        feedback(
          "error",
          `Perubahan ditolak: pemakaian ${violation[0]} (${fmtNumber(violation[1])}) melebihi limit plan ${plan.name} (${fmtNumber(limits[violation[0]])}).`,
        ),
      );
    }
  }

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    if (existing) {
      await tx.tenantSubscription.update({
        where: { id: existing.id },
        data: {
          planId: plan.id,
          billingCycle: plan.billingCycle,
          effectiveLimits: plan.limits,
          pendingPlanId: null,
          pendingChangeAt: null,
        },
      });
    } else {
      await tx.tenantSubscription.create({
        data: {
          tenantId: context.tenantId,
          planId: plan.id,
          status: "ACTIVE",
          billingCycle: plan.billingCycle,
          periodStart: now,
          periodEnd: addCycle(now, plan.billingCycle),
          effectiveLimits: plan.limits,
        },
      });
    }
    await tx.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "subscription.plan_change",
        entityType: "tenantSubscription",
        entityId: existing?.id ?? context.tenantId,
        beforeJson: existing ? JSON.stringify({ planId: existing.planId }) : null,
        afterJson: JSON.stringify({ planId: plan.id }),
      },
    });
  });
  revalidatePath("/subscription");
  redirect(feedback("ok", `Plan aktif sekarang: ${plan.name}.`));
}

export async function cancelSubscription() {
  const context = await requirePermission(PERMISSIONS.TENANT_SETTINGS_UPDATE);
  if (!isBranchWide(context)) deny();
  const subscription = await prisma.tenantSubscription.findUnique({ where: { tenantId: context.tenantId } });
  if (!subscription) redirect(feedback("error", "Belum ada langganan aktif."));
  await prisma.$transaction([
    prisma.tenantSubscription.update({ where: { id: subscription.id }, data: { cancelAtPeriodEnd: true } }),
    prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "subscription.cancel",
        entityType: "tenantSubscription",
        entityId: subscription.id,
        afterJson: JSON.stringify({ cancelAtPeriodEnd: true }),
      },
    }),
  ]);
  revalidatePath("/subscription");
  redirect(feedback("ok", "Langganan akan berhenti di akhir periode."));
}

export async function renewSubscription() {
  const context = await requirePermission(PERMISSIONS.TENANT_SETTINGS_UPDATE);
  if (!isBranchWide(context)) deny();
  const subscription = await prisma.tenantSubscription.findUnique({
    where: { tenantId: context.tenantId },
    include: { plan: true, pendingPlan: true },
  });
  if (!subscription) redirect(feedback("error", "Belum ada langganan aktif."));

  const now = new Date();
  const base = subscription.periodEnd > now ? subscription.periodEnd : now;
  const nextPlan = subscription.pendingPlan ?? subscription.plan;
  const periodEnd = addCycle(base, subscription.billingCycle);

  await prisma.$transaction([
    prisma.tenantSubscription.update({
      where: { id: subscription.id },
      data: {
        planId: nextPlan.id,
        pendingPlanId: null,
        pendingChangeAt: null,
        effectiveLimits: nextPlan.limits,
        status: "ACTIVE",
        cancelAtPeriodEnd: false,
        periodStart: base,
        periodEnd,
      },
    }),
    prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "subscription.renew",
        entityType: "tenantSubscription",
        entityId: subscription.id,
        afterJson: JSON.stringify({ planId: nextPlan.id, periodStart: base, periodEnd }),
      },
    }),
  ]);
  revalidatePath("/subscription");
  redirect(feedback("ok", `Langganan diperpanjang sampai ${periodEnd.toISOString().slice(0, 10)}.`));
}

export async function recordUsage(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_SETTINGS_UPDATE);
  if (!isBranchWide(context)) deny();
  const metricKey = text(formData, "metricKey").toLowerCase();
  const usedValue = Number(formData.get("usedValue"));
  const limitRaw = text(formData, "limitValue");
  if (!METRIC_KEY_RE.test(metricKey) || !Number.isFinite(usedValue) || usedValue < 0) {
    redirect(feedback("error", "Metric key atau nilai pemakaian tidak valid."));
  }

  const { start, end } = await currentPeriod(context.tenantId);
  const subscription = await prisma.tenantSubscription.findUnique({
    where: { tenantId: context.tenantId },
    include: { plan: true },
  });
  const limits = parseLimits(subscription?.effectiveLimits || subscription?.plan.limits);
  const limitValue = limitRaw
    ? Number(limitRaw)
    : typeof limits[metricKey] === "number"
      ? limits[metricKey]
      : null;
  const source = "AGGREGATED";

  await prisma.tenantUsageMetric.upsert({
    where: {
      usage_ingest_idempotency: { tenantId: context.tenantId, metricKey, periodStart: start, periodEnd: end, source },
    },
    update: { usedValue, limitValue, recordedAt: new Date() },
    create: {
      tenantId: context.tenantId,
      metricKey,
      periodStart: start,
      periodEnd: end,
      usedValue,
      limitValue,
      source,
    },
  });

  if (limitValue && limitValue > 0) {
    for (const threshold of ALERT_THRESHOLDS) {
      if ((usedValue / limitValue) * 100 >= threshold) {
        await prisma.tenantUsageAlert.upsert({
          where: {
            usage_alert_dedupe: {
              tenantId: context.tenantId,
              metricKey,
              thresholdPercent: threshold,
              periodStart: start,
              periodEnd: end,
            },
          },
          update: {},
          create: {
            tenantId: context.tenantId,
            metricKey,
            thresholdPercent: threshold,
            periodStart: start,
            periodEnd: end,
            triggeredAt: new Date(),
          },
        });
      }
    }
  }

  await prisma.auditLog.create({
    data: {
      tenantId: context.tenantId,
      actorId: context.userId,
      action: "usage.record",
      entityType: "tenantUsageMetric",
      entityId: `${metricKey}:${start.toISOString()}`,
      afterJson: JSON.stringify({ metricKey, usedValue, limitValue }),
    },
  });
  revalidatePath("/subscription");
  redirect(feedback("ok", `Pemakaian ${metricKey} dicatat: ${fmtNumber(usedValue)}.`));
}

export async function acknowledgeUsageAlert(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_SETTINGS_UPDATE);
  if (!isBranchWide(context)) deny();
  const id = text(formData, "id");
  const alert = await prisma.tenantUsageAlert.findFirst({ where: { id, tenantId: context.tenantId } });
  if (!alert) redirect(feedback("error", "Alert tidak ditemukan."));
  await prisma.tenantUsageAlert.update({
    where: { id: alert.id },
    data: { status: "ACKNOWLEDGED", notifiedAt: new Date() },
  });
  revalidatePath("/subscription");
  redirect(feedback("ok", `Alert ${alert.metricKey} (${alert.thresholdPercent}%) ditandai ditangani.`));
}
