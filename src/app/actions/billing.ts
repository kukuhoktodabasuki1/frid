"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { requireAccessContext } from "@/lib/guards";
import { canAccessStudent, hasPermission, isTenantWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import {
  currentPeriodJakarta,
  generateMonthlyInvoices,
  isValidPeriod,
  monthInfo,
} from "@/lib/monthlyBilling";

type FormState = { ok?: boolean; message?: string; error?: string };

class BillingActionError extends Error {}

const PARENT_PAYMENT_METHODS = new Set(["bank_transfer", "qris_static", "ewallet", "cash", "other"]);

function revalidateBillingPages() {
  revalidatePath("/portal");
  revalidatePath("/invoices");
  revalidatePath("/payments");
  revalidatePath("/billing-monthly");
  revalidatePath("/dashboard");
}

function billingMonthlyUrl(kind: "ok" | "error", message: string) {
  return `/billing-monthly?${new URLSearchParams({ [kind]: message }).toString()}`;
}

export async function submitParentPayment(prevState: FormState, formData: FormData): Promise<FormState> {
  void prevState;
  const context = await requirePermission(PERMISSIONS.TENANT_PAYMENT_CREATE);

  const invoiceId = String(formData.get("invoiceId") || "").trim();
  const rawAmount = Number(formData.get("amount") || 0);
  const amount = Math.round(rawAmount);
  const method = String(formData.get("method") || "bank_transfer");
  const referenceNo = String(formData.get("referenceNo") || "").trim().slice(0, 120);
  const proofNote = String(formData.get("proofNote") || "").trim().slice(0, 500);
  const note = String(formData.get("note") || "").trim().slice(0, 500);
  const paidAtRaw = String(formData.get("paidAt") || "").trim();
  const idempotencyKey = String(formData.get("idempotencyKey") || "").trim().slice(0, 80) || cryptoRandom();

  if (!invoiceId) return { error: "Invoice wajib dipilih." };
  if (!Number.isFinite(rawAmount) || !Number.isInteger(amount) || amount <= 0) {
    return { error: "Nominal pembayaran harus berupa angka bulat lebih dari 0." };
  }
  if (!PARENT_PAYMENT_METHODS.has(method)) {
    return { error: "Metode pembayaran tidak valid." };
  }
  if (method !== "cash" && !referenceNo) {
    return { error: "Nomor referensi / berita transfer wajib diisi untuk pembayaran non-tunai." };
  }

  const existingInvoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, tenantId: context.tenantId },
    select: { id: true, studentId: true, status: true, number: true },
  });
  if (!existingInvoice) return { error: "Invoice tidak ditemukan." };
  if (!(await canAccessStudent(context, existingInvoice.studentId, "pay"))) {
    return { error: "Anda tidak memiliki izin membayar tagihan untuk siswa ini." };
  }
  if (["paid", "void"].includes(existingInvoice.status)) {
    return { error: `Invoice ${existingInvoice.number} sudah lunas atau tidak dapat dibayar.` };
  }

  const paidAt = paidAtRaw && !Number.isNaN(new Date(`${paidAtRaw}T00:00:00.000Z`).getTime())
    ? new Date(`${paidAtRaw}T00:00:00.000Z`)
    : new Date();

  try {
    await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findFirst({
        where: { id: invoiceId, tenantId: context.tenantId },
      });
      if (!invoice) throw new BillingActionError("Invoice tidak ditemukan.");
      if (["paid", "void"].includes(invoice.status)) {
        throw new BillingActionError("Invoice sudah lunas atau tidak dapat dibayar.");
      }

      const pendingSum = await tx.payment.aggregate({
        where: { tenantId: context.tenantId, invoiceId: invoice.id, status: "pending" },
        _sum: { amount: true },
      });
      const reserved = pendingSum._sum.amount || 0;
      const available = Math.max(0, invoice.balanceAmount - reserved);
      if (amount > available) {
        throw new BillingActionError(
          `Nominal melebihi sisa tagihan yang dapat diajukan (${available.toLocaleString("id-ID")}). ${
            reserved > 0 ? "Sebagian tagihan sedang menunggu verifikasi pembayaran sebelumnya." : ""
          }`.trim(),
        );
      }

      const payment = await tx.payment.create({
        data: {
          tenantId: context.tenantId,
          invoiceId: invoice.id,
          studentId: invoice.studentId,
          method,
          amount,
          status: "pending",
          paidAt,
          referenceNo: referenceNo || null,
          proofNote: proofNote || null,
          note: note || null,
          submittedById: context.userId,
          idempotencyKey: `parent:${context.userId}:${idempotencyKey}`,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: context.tenantId,
          actorId: context.userId,
          action: "payment.submit",
          entityType: "payment",
          entityId: payment.id,
          afterJson: JSON.stringify({
            invoiceId: invoice.id,
            invoiceNumber: invoice.number,
            amount,
            method,
            referenceNo,
            source: "parent_portal",
          }),
        },
      });
    });
  } catch (err) {
    if (err instanceof BillingActionError) return { error: err.message };
    if ((err as { code?: string })?.code === "P2002") {
      revalidateBillingPages();
      return { ok: true, message: "Pembayaran ini sudah tercatat (pengiriman ganda diabaikan). Menunggu verifikasi admin." };
    }
    console.error("submitParentPayment error:", err);
    return { error: "Terjadi kesalahan saat menyimpan pembayaran. Silakan coba lagi." };
  }

  revalidateBillingPages();
  return { ok: true, message: "Pembayaran berhasil dikirim! Admin keuangan akan memverifikasi pembayaran Anda." };
}

function cryptoRandom(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function cancelParentPayment(prevState: FormState, formData: FormData): Promise<FormState> {
  void prevState;
  const context = await requirePermission(PERMISSIONS.TENANT_PAYMENT_CREATE);
  const paymentId = String(formData.get("paymentId") || "").trim();
  if (!paymentId) return { error: "ID pembayaran tidak valid." };

  const payment = await prisma.payment.findFirst({
    where: { id: paymentId, tenantId: context.tenantId },
  });
  if (!payment) return { error: "Pembayaran tidak ditemukan." };
  if (payment.status !== "pending") {
    return { error: "Hanya pembayaran yang masih menunggu verifikasi yang dapat dibatalkan." };
  }
  if (!(await canAccessStudent(context, payment.studentId, "pay"))) {
    return { error: "Anda tidak memiliki izin membatalkan pembayaran ini." };
  }

  await prisma.$transaction(async (tx) => {
    await tx.payment.update({
      where: { id: payment.id },
      data: { status: "cancelled", rejectedReason: null },
    });
    await tx.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "payment.cancel_self",
        entityType: "payment",
        entityId: payment.id,
        afterJson: JSON.stringify({ previousStatus: payment.status }),
      },
    });
  });

  revalidateBillingPages();
  return { ok: true, message: "Pengajuan pembayaran dibatalkan." };
}

// ---------- Admin / Finance: Tagihan Bulanan ----------

export async function createMonthlyPlan(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_INVOICE_CREATE);
  const tenantId = context.tenantId;
  let okMessage = "";
  let errorMessage = "";

  try {
    const studentId = String(formData.get("studentId") || "").trim();
    const title = String(formData.get("title") || "SPP Bulanan").trim().slice(0, 100) || "SPP Bulanan";
    const amount = Math.round(Number(formData.get("amount") || 0));
    const discountAmount = Math.round(Number(formData.get("discountAmount") || 0));
    const dueDay = Math.round(Number(formData.get("dueDay") || 10));
    const startPeriod = String(formData.get("startPeriod") || "").trim();
    const endPeriodRaw = String(formData.get("endPeriod") || "").trim();
    const endPeriod = endPeriodRaw || null;
    const packageId = String(formData.get("packageId") || "").trim() || null;

    if (!studentId) throw new BillingActionError("Siswa wajib dipilih.");
    if (!Number.isInteger(amount) || amount <= 0) throw new BillingActionError("Nominal bulanan harus lebih dari 0.");
    if (!Number.isInteger(discountAmount) || discountAmount < 0 || discountAmount > amount) {
      throw new BillingActionError("Diskon tidak valid (harus antara 0 dan nominal bulanan).");
    }
    if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 28) throw new BillingActionError("Tanggal jatuh tempo harus 1–28.");
    if (!isValidPeriod(startPeriod)) throw new BillingActionError("Periode mulai tidak valid (YYYY-MM).");
    monthInfo(startPeriod);
    if (endPeriod && (!isValidPeriod(endPeriod) || endPeriod < startPeriod)) {
      throw new BillingActionError("Periode selesai harus sama dengan atau setelah periode mulai.");
    }

    const student = await prisma.student.findFirst({ where: { id: studentId, tenantId } });
    if (!student) throw new BillingActionError("Siswa tidak ditemukan.");
    if (!isTenantWide(context) && student.branchId && !context.branchIds.includes(student.branchId)) {
      throw new BillingActionError("Siswa berada di luar cabang akses Anda.");
    }
    if (packageId) {
      const pkg = await prisma.package.findFirst({ where: { id: packageId, tenantId } });
      if (!pkg) throw new BillingActionError("Paket referensi tidak ditemukan.");
    }

    const plan = await prisma.monthlyBillingPlan.create({
      data: {
        tenantId,
        studentId,
        packageId,
        title,
        amount,
        discountAmount,
        dueDay,
        startPeriod,
        endPeriod,
        status: "active",
      },
    });

    await prisma.auditLog.create({
      data: {
        tenantId,
        actorId: context.userId,
        action: "monthly_plan.create",
        entityType: "monthlyBillingPlan",
        entityId: plan.id,
        afterJson: JSON.stringify({ studentId, title, amount, discountAmount, startPeriod, endPeriod, dueDay }),
      },
    });

    // Langsung pastikan invoice bulan berjalan dibuat (idempotent, tanpa duplikat).
    const gen = await generateMonthlyInvoices({
      tenantId,
      period: currentPeriodJakarta(),
      actorId: context.userId,
      respectTenantToggle: false,
    });

    okMessage = `Tagihan bulanan "${title}" ditambahkan untuk ${student.name}. ${gen.created} invoice bulan berjalan langsung dibuat.`;
  } catch (err) {
    if (err instanceof BillingActionError) errorMessage = err.message;
    else if ((err as { code?: string })?.code === "P2002") {
      errorMessage = "Tagihan bulanan dengan judul yang sama sudah ada untuk siswa ini. Gunakan judul berbeda atau nonaktifkan tagihan lama.";
    } else {
      console.error("createMonthlyPlan error:", err);
      errorMessage = "Gagal menyimpan tagihan bulanan.";
    }
  }

  revalidateBillingPages();
  if (errorMessage) redirect(billingMonthlyUrl("error", errorMessage));
  redirect(billingMonthlyUrl("ok", okMessage));
}

export async function updateMonthlyPlanStatus(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_INVOICE_CREATE);
  const planId = String(formData.get("planId") || "").trim();
  const status = String(formData.get("status") || "");
  if (!["active", "paused", "stopped"].includes(status)) {
    redirect(billingMonthlyUrl("error", "Status tagihan bulanan tidak valid."));
  }

  const plan = await prisma.monthlyBillingPlan.findFirst({
    where: { id: planId, tenantId: context.tenantId },
  });
  if (!plan) redirect(billingMonthlyUrl("error", "Tagihan bulanan tidak ditemukan."));

  await prisma.monthlyBillingPlan.update({ where: { id: plan.id }, data: { status } });
  await prisma.auditLog.create({
    data: {
      tenantId: context.tenantId,
      actorId: context.userId,
      action: "monthly_plan.status",
      entityType: "monthlyBillingPlan",
      entityId: plan.id,
      beforeJson: JSON.stringify({ status: plan.status }),
      afterJson: JSON.stringify({ status }),
    },
  });

  revalidateBillingPages();
  redirect(billingMonthlyUrl("ok", `Status tagihan "${plan.title}" diubah menjadi ${status}.`));
}

export async function generateMonthlyInvoicesAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_INVOICE_CREATE);
  const period = String(formData.get("period") || "").trim() || currentPeriodJakarta();
  const dueDate = String(formData.get("dueDate") || "").trim();

  let message = "";
  let errorMessage = "";
  try {
    const res = await generateMonthlyInvoices({
      tenantId: context.tenantId,
      period,
      dueDateOverride: dueDate || undefined,
      actorId: context.userId,
      respectTenantToggle: false,
    });
    message = res.created > 0
      ? `Generate ${res.label}: ${res.created} invoice berhasil dibuat, ${res.skipped} dilewati (sudah ada atau di luar periode).`
      : `Generate ${res.label}: tidak ada invoice baru. ${res.skipped} tagihan dilewati (sudah dibuat, di luar rentang periode, atau belum ada tagihan bulanan aktif).`;
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : "Gagal generate invoice bulanan.";
  }

  revalidateBillingPages();
  if (errorMessage) redirect(billingMonthlyUrl("error", errorMessage));
  redirect(billingMonthlyUrl("ok", message));
}

export async function updateBillingSettings(formData: FormData) {
  const context = await requireAccessContext();
  if (
    !hasPermission(context, PERMISSIONS.TENANT_SETTINGS_UPDATE) &&
    !hasPermission(context, PERMISSIONS.TENANT_INVOICE_UPDATE)
  ) {
    redirect("/dashboard?error=forbidden");
  }

  const autoBillingEnabled = formData.get("autoBillingEnabled") === "on";
  const rawDueDay = Math.round(Number(formData.get("billingDueDay") || 10));
  const billingDueDay = Math.min(28, Math.max(1, Number.isFinite(rawDueDay) ? rawDueDay : 10));
  const billingBankInfo = String(formData.get("billingBankInfo") || "").trim().slice(0, 2000) || null;

  await prisma.tenant.update({
    where: { id: context.tenantId },
    data: { autoBillingEnabled, billingDueDay, billingBankInfo },
  });
  await prisma.auditLog.create({
    data: {
      tenantId: context.tenantId,
      actorId: context.userId,
      action: "billing.settings_update",
      entityType: "tenant",
      entityId: context.tenantId,
      afterJson: JSON.stringify({ autoBillingEnabled, billingDueDay }),
    },
  });

  revalidateBillingPages();
  redirect(billingMonthlyUrl("ok", "Pengaturan tagihan bulanan dan info rekening berhasil disimpan."));
}
