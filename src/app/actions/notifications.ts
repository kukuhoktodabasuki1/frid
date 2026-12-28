"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isBranchWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import { normalizeWhatsAppNumber, sendWhatsApp } from "@/lib/whatsapp";

function feedback(kind: "ok" | "error", message: string) {
  return `/notifications?${new URLSearchParams({ [kind]: message }).toString()}`;
}

function text(formData: FormData, key: string) {
  return String(formData.get(key) || "").trim();
}

function deny(): never {
  redirect("/dashboard?error=forbidden");
}

async function attemptSend(messageId: string) {
  const message = await prisma.whatsAppMessage.findUnique({ where: { id: messageId } });
  if (!message) return null;
  const result = await sendWhatsApp({ to: message.to, body: message.body });
  await prisma.whatsAppMessage.update({
    where: { id: message.id },
    data: result.ok
      ? {
          status: "SENT",
          providerMessageId: result.providerMessageId,
          sentAt: new Date(),
          attempts: { increment: 1 },
          error: null,
        }
      : {
          status: result.skipped ? "SKIPPED" : "FAILED",
          error: result.error,
          attempts: { increment: 1 },
        },
  });
  return result;
}

export async function sendGuardianWhatsApp(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_SETTINGS_UPDATE);
  if (!isBranchWide(context)) deny();
  const guardianId = text(formData, "guardianId");
  const body = text(formData, "body");
  if (!body) redirect(feedback("error", "Isi pesan wajib diisi."));

  const guardian = await prisma.guardian.findFirst({ where: { id: guardianId, tenantId: context.tenantId } });
  if (!guardian) redirect(feedback("error", "Wali tidak ditemukan."));
  const to = normalizeWhatsAppNumber(guardian.whatsapp || guardian.phone);
  if (!to) redirect(feedback("error", `Nomor WhatsApp ${guardian.name} tidak valid (isi 08xx/628xx di profil wali).`));

  const message = await prisma.whatsAppMessage.create({
    data: { tenantId: context.tenantId, guardianId, to, body, createdBy: context.userId },
  });
  const result = await attemptSend(message.id);
  revalidatePath("/notifications");
  if (result?.ok) redirect(feedback("ok", `Pesan WhatsApp ke ${guardian.name} terkirim.`));
  redirect(feedback("error", `Pesan ke ${guardian.name} gagal: ${result && !result.ok ? result.error : "tidak diketahui"}`));
}

export async function sendInvoiceReminder(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_SETTINGS_UPDATE);
  if (!isBranchWide(context)) deny();
  const invoiceId = text(formData, "invoiceId");
  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, tenantId: context.tenantId },
    include: {
      student: {
        include: {
          guardians: { where: { status: "ACTIVE" }, include: { guardian: true } },
        },
      },
    },
  });
  if (!invoice) redirect(feedback("error", "Invoice tidak ditemukan."));

  const amount = invoice.balanceAmount > 0 ? invoice.balanceAmount : invoice.totalAmount;
  const money = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(amount);
  const body = `Halo Bapak/Ibu, tagihan ${invoice.number} sebesar ${money} untuk ${invoice.student.name} belum lunas. Silakan cek portal orang tua atau hubungi admin. Terima kasih.`;

  let queued = 0;
  let sent = 0;
  const failed: string[] = [];
  for (const link of invoice.student.guardians) {
    const to = normalizeWhatsAppNumber(link.guardian.whatsapp || link.guardian.phone);
    if (!to) continue;
    const message = await prisma.whatsAppMessage.create({
      data: {
        tenantId: context.tenantId,
        guardianId: link.guardianId,
        studentId: invoice.studentId,
        invoiceId: invoice.id,
        to,
        body,
        createdBy: context.userId,
      },
    });
    queued++;
    const result = await attemptSend(message.id);
    if (result?.ok) sent++;
    else failed.push(link.guardian.name);
  }
  revalidatePath("/notifications");
  if (queued === 0) {
    redirect(feedback("error", "Tidak ada wali dengan nomor WhatsApp valid pada siswa ini."));
  }
  if (failed.length > 0) {
    redirect(feedback("error", `${sent} terkirim, ${failed.length} gagal (${failed.join(", ")}). Cek outbox untuk detail.`));
  }
  redirect(feedback("ok", `Pengingat tagihan dikirim ke ${sent} wali.`));
}

export async function resendWhatsApp(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_SETTINGS_UPDATE);
  if (!isBranchWide(context)) deny();
  const id = text(formData, "id");
  const message = await prisma.whatsAppMessage.findFirst({ where: { id, tenantId: context.tenantId } });
  if (!message) redirect(feedback("error", "Pesan tidak ditemukan."));

  const result = await attemptSend(message.id);
  revalidatePath("/notifications");
  if (result?.ok) redirect(feedback("ok", "Pesan dikirim ulang."));
  redirect(feedback("error", `Gagal mengirim ulang: ${result && !result.ok ? result.error : "tidak diketahui"}`));
}
