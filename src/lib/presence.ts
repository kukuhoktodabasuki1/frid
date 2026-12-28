import "server-only";

import { prisma } from "./db";
import { jakartaDayRange } from "./timezone";
import { normalizeWhatsAppNumber } from "./whatsapp";
import { createAndSendWhatsApp } from "./whatsappOutbox";

const MIN_GAP_MS = Math.max(0, Number(process.env.PRESENCE_MIN_GAP_SECONDS ?? 120)) * 1000;

export type PresenceResult = {
  direction: "IN" | "OUT";
  scannedAt: Date;
  tooSoon: boolean;
  notified: number;
};

/**
 * Catat murid masuk/pulang berdasarkan scan kartu bergantian (IN → OUT → IN).
 * Scan berulang dalam jeda singkat diabaikan agar tidak dobel notifikasi.
 */
export async function recordPresence(params: {
  tenantId: string;
  studentId: string;
  studentName: string;
  source: "kiosk" | "staff";
  uid?: string | null;
}): Promise<PresenceResult> {
  const now = new Date();
  const { start, end } = jakartaDayRange(now);
  const last = await prisma.studentPresenceLog.findFirst({
    where: { tenantId: params.tenantId, studentId: params.studentId, scannedAt: { gte: start, lt: end } },
    orderBy: { scannedAt: "desc" },
  });

  if (last && now.getTime() - last.scannedAt.getTime() < MIN_GAP_MS) {
    return {
      direction: last.direction === "OUT" ? "OUT" : "IN",
      scannedAt: last.scannedAt,
      tooSoon: true,
      notified: 0,
    };
  }

  const direction: "IN" | "OUT" = last?.direction === "IN" ? "OUT" : "IN";
  const log = await prisma.studentPresenceLog.create({
    data: {
      tenantId: params.tenantId,
      studentId: params.studentId,
      direction,
      scannedAt: now,
      source: params.source,
      uid: params.uid ?? null,
    },
  });

  let notified = 0;
  try {
    const guardians = await prisma.studentGuardian.findMany({
      where: {
        tenantId: params.tenantId,
        studentId: params.studentId,
        status: "ACTIVE",
        canViewAttendance: true,
      },
      include: { guardian: true },
    });
    const time = new Intl.DateTimeFormat("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Jakarta",
    }).format(now);
    const dateLabel = new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeZone: "Asia/Jakarta" }).format(now);

    for (const link of guardians) {
      const to = normalizeWhatsAppNumber(link.guardian.whatsapp || link.guardian.phone);
      if (!to) continue;
      const body =
        direction === "IN"
          ? `Halo Bapak/Ibu ${link.guardian.name}, ${params.studentName} tercatat MASUK bimbel pada ${dateLabel} pukul ${time} WIB.`
          : `Halo Bapak/Ibu ${link.guardian.name}, ${params.studentName} tercatat PULANG dari bimbel pada ${dateLabel} pukul ${time} WIB.`;
      await createAndSendWhatsApp({
        tenantId: params.tenantId,
        guardianId: link.guardianId,
        studentId: params.studentId,
        to,
        body,
      });
      notified++;
    }
  } catch (error) {
    console.error("[presence] gagal membuat notifikasi WhatsApp:", error);
  }

  return { direction, scannedAt: log.scannedAt, tooSoon: false, notified };
}
