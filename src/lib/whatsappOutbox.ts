import "server-only";

import { prisma } from "./db";
import { sendWhatsApp, type WhatsAppSendResult } from "./whatsapp";

/** Simpan pesan ke outbox lalu langsung coba kirim via WhatsApp Cloud API. */
export async function createAndSendWhatsApp(input: {
  tenantId: string;
  guardianId?: string | null;
  studentId?: string | null;
  invoiceId?: string | null;
  to: string;
  body: string;
  createdBy?: string | null;
}): Promise<{ messageId: string; result: WhatsAppSendResult }> {
  const message = await prisma.whatsAppMessage.create({
    data: {
      tenantId: input.tenantId,
      guardianId: input.guardianId ?? null,
      studentId: input.studentId ?? null,
      invoiceId: input.invoiceId ?? null,
      to: input.to,
      body: input.body,
      createdBy: input.createdBy ?? null,
    },
  });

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

  return { messageId: message.id, result };
}
