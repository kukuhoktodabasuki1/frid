import "server-only";

import crypto from "crypto";
import { prisma } from "./db";

const MONTH_NAMES = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

const PERIOD_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function jakartaYmd(d = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function currentPeriodJakarta(): string {
  return jakartaYmd().slice(0, 7);
}

export function isValidPeriod(period: string): boolean {
  return PERIOD_RE.test(period);
}

export function monthInfo(period: string) {
  if (!PERIOD_RE.test(period)) {
    throw new Error("Format periode harus YYYY-MM (contoh: 2027-01).");
  }
  const year = Number(period.slice(0, 4));
  const month = Number(period.slice(5, 7));
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    period,
    start: `${period}-01`,
    end: `${period}-${String(lastDay).padStart(2, "0")}`,
    lastDay,
    label: `${MONTH_NAMES[month - 1]} ${year}`,
  };
}

export function dueDateForPeriod(period: string, dueDay: number): string {
  const info = monthInfo(period);
  const day = Math.min(Math.max(1, Math.round(dueDay || 10)), info.lastDay);
  return `${period}-${String(day).padStart(2, "0")}`;
}

export async function refreshOverdueInvoices(tenantId: string) {
  const today = new Date(`${jakartaYmd()}T00:00:00.000Z`);
  await prisma.invoice.updateMany({
    where: { tenantId, status: { in: ["issued", "partial"] }, dueDate: { lt: today } },
    data: { status: "overdue" },
  });
}

export type GenerateMonthlyResult = {
  period: string;
  label: string;
  created: number;
  skipped: number;
  totalAmount: number;
  disabled: boolean;
};

export async function generateMonthlyInvoices(opts: {
  tenantId: string;
  period: string;
  dueDateOverride?: string;
  actorId?: string | null;
  respectTenantToggle?: boolean;
}): Promise<GenerateMonthlyResult> {
  const info = monthInfo(opts.period);
  const tenant = await prisma.tenant.findUnique({ where: { id: opts.tenantId } });
  if (!tenant) throw new Error("Tenant tidak ditemukan.");

  if (opts.respectTenantToggle !== false && !tenant.autoBillingEnabled) {
    return { period: info.period, label: info.label, created: 0, skipped: 0, totalAmount: 0, disabled: true };
  }

  const dueOverride = opts.dueDateOverride?.trim();
  if (dueOverride && (!DATE_RE.test(dueOverride) || Number.isNaN(new Date(`${dueOverride}T00:00:00.000Z`).getTime()))) {
    throw new Error("Tanggal jatuh tempo tidak valid.");
  }

  const todayYmd = jakartaYmd();
  const issueDate = new Date(`${todayYmd}T00:00:00.000Z`);

  const result = await prisma.$transaction(async (tx) => {
    const plans = await tx.monthlyBillingPlan.findMany({
      where: {
        tenantId: opts.tenantId,
        status: "active",
        startPeriod: { lte: info.period },
        OR: [{ endPeriod: null }, { endPeriod: { gte: info.period } }],
        student: { status: "active" },
      },
      include: { student: true },
      orderBy: { createdAt: "asc" },
    });

    const existing = await tx.invoice.findMany({
      where: {
        tenantId: opts.tenantId,
        billingPeriod: info.period,
        monthlyPlanId: { in: plans.map((p) => p.id) },
      },
      select: { monthlyPlanId: true },
    });
    const existingPlanIds = new Set(existing.map((i) => i.monthlyPlanId).filter(Boolean));

    let created = 0;
    let skipped = 0;
    let totalAmount = 0;
    const invoiceIds: string[] = [];

    for (const plan of plans) {
      if (existingPlanIds.has(plan.id)) {
        skipped++;
        continue;
      }
      const gross = Math.max(0, Math.round(plan.amount));
      const discount = Math.min(Math.max(0, Math.round(plan.discountAmount)), gross);
      const total = Math.max(0, gross - discount);
      if (total <= 0) {
        skipped++;
        continue;
      }

      const dueYmd = dueOverride || dueDateForPeriod(info.period, plan.dueDay || tenant.billingDueDay || 10);
      const status = dueYmd < todayYmd ? "overdue" : "issued";
      const number = `INV-${info.period.replace("-", "")}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

      const invoice = await tx.invoice.create({
        data: {
          tenantId: opts.tenantId,
          studentId: plan.studentId,
          branchId: plan.student.branchId,
          monthlyPlanId: plan.id,
          billingPeriod: info.period,
          number,
          status,
          issueDate,
          dueDate: new Date(`${dueYmd}T00:00:00.000Z`),
          subtotal: gross,
          discountAmount: discount,
          adminFee: 0,
          totalAmount: total,
          paidAmount: 0,
          balanceAmount: total,
          notes: plan.notes,
          items: {
            create: [
              {
                tenantId: opts.tenantId,
                packageId: plan.packageId,
                description: `${plan.title} - ${info.label}`.slice(0, 200),
                qty: 1,
                unitPrice: gross,
                amount: gross,
              },
            ],
          },
        },
      });

      created++;
      totalAmount += total;
      invoiceIds.push(invoice.id);
    }

    if (created > 0 || opts.actorId) {
      await tx.auditLog.create({
        data: {
          tenantId: opts.tenantId,
          actorId: opts.actorId ?? null,
          action: "invoice.monthly_generate",
          entityType: "monthly_invoice_batch",
          entityId: info.period,
          afterJson: JSON.stringify({ period: info.period, created, skipped, totalAmount, invoiceIds }),
        },
      });
    }

    return { created, skipped, totalAmount };
  });

  return { period: info.period, label: info.label, disabled: false, ...result };
}

/** Auto-generate catch-up aman tanpa duplikat saat halaman dibuka mulai tanggal 1. */
export async function ensureCurrentMonthlyInvoices(tenantId: string): Promise<GenerateMonthlyResult | null> {
  try {
    return await generateMonthlyInvoices({
      tenantId,
      period: currentPeriodJakarta(),
      respectTenantToggle: true,
    });
  } catch (err) {
    if ((err as { code?: string })?.code === "P2002") return null;
    console.error("ensureCurrentMonthlyInvoices error:", err);
    return null;
  }
}
