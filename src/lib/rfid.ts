import "server-only";

import { prisma } from "./db";
import { jakartaDayRange } from "./timezone";

const UID_RE = /^[A-Z0-9:_-]{1,64}$/;

export function normalizeRfidUid(raw: FormDataEntryValue | string | null) {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
}

export function isValidRfidUid(uid: string) {
  return UID_RE.test(uid);
}

export type RfidOutcomeReason =
  | "checked_in"
  | "updated"
  | "already_present"
  | "no_session"
  | "session_done";

export type RfidOutcome = {
  reason: RfidOutcomeReason;
  sessionLabel?: string;
  sessionStartsAt?: Date;
  sessionEndsAt?: Date;
  attendanceId?: string;
};

type CardHolder = { id: string; tenantId: string };

/**
 * Catat kehadiran pemegang kartu pada sesi terdekat hari ini.
 * Tidak memotong kuota; kuota dipotong saat sesi ditandai selesai.
 */
export async function recordRfidAttendance(
  holder: CardHolder,
  options: { actorId: string | null; source: "staff" | "kiosk" },
): Promise<RfidOutcome> {
  const { start, end } = jakartaDayRange();
  const sessions = await prisma.session.findMany({
    where: {
      tenantId: holder.tenantId,
      startsAt: { gte: start, lt: end },
      status: { not: "canceled" },
      OR: [
        { class: { enrollments: { some: { studentId: holder.id } } } },
        { studentId: holder.id },
      ],
    },
    include: {
      class: true,
      subject: true,
      attendances: { where: { studentId: holder.id } },
    },
  });

  if (sessions.length === 0) return { reason: "no_session" };

  const now = new Date();
  sessions.sort((a, b) => {
    const aDone = a.status === "done" ? 1 : 0;
    const bDone = b.status === "done" ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    return Math.abs(a.startsAt.getTime() - now.getTime()) - Math.abs(b.startsAt.getTime() - now.getTime());
  });
  const session = sessions[0];
  const sessionLabel = session.class?.name || `Privat ${session.subject?.name || ""}`.trim() || "Sesi";
  const base = {
    sessionLabel,
    sessionStartsAt: session.startsAt,
    sessionEndsAt: session.endsAt,
  };
  const existing = session.attendances[0];

  if (existing?.status === "present") {
    return { ...base, reason: "already_present", attendanceId: existing.id };
  }
  if (session.status === "done") {
    return { ...base, reason: "session_done" };
  }

  const attendance = await prisma.sessionAttendance.upsert({
    where: { sessionId_studentId: { sessionId: session.id, studentId: holder.id } },
    update: { status: "present", markedById: options.actorId, markedAt: now },
    create: {
      tenantId: holder.tenantId,
      sessionId: session.id,
      studentId: holder.id,
      status: "present",
      markedById: options.actorId,
    },
  });

  await prisma.auditLog.create({
    data: {
      tenantId: holder.tenantId,
      actorId: options.actorId,
      action: `attendance.rfid_${options.source}_${existing ? "update" : "check_in"}`,
      entityType: "sessionAttendance",
      entityId: attendance.id,
      beforeJson: existing ? JSON.stringify({ status: existing.status }) : null,
      afterJson: JSON.stringify({
        status: "present",
        sessionId: session.id,
        studentId: holder.id,
        source: options.source,
      }),
    },
  });

  return { ...base, reason: existing ? "updated" : "checked_in", attendanceId: attendance.id };
}
