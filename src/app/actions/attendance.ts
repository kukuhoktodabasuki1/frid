"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { canAccessStudent } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import { isValidRfidUid, normalizeRfidUid, recordRfidAttendance } from "@/lib/rfid";
import { recordPresence } from "@/lib/presence";
import type { ScanReason, ScanState } from "@/lib/scanTypes";

function fail(reason: ScanReason, uid: string, message: string): ScanState {
  return { ok: false, reason, uid, message, at: new Date().toISOString() };
}

export async function scanRfidCard(_prev: ScanState, formData: FormData): Promise<ScanState> {
  const context = await requirePermission(PERMISSIONS.TENANT_ATTENDANCE_CREATE);
  const uid = normalizeRfidUid(formData.get("uid"));

  if (!uid) {
    return fail("invalid", uid, "UID kartu kosong. Tempel kartu ke reader lalu tekan Enter.");
  }
  if (!isValidRfidUid(uid)) {
    return fail("invalid", uid, "Format UID kartu tidak dikenali.");
  }

  const student = await prisma.student.findFirst({
    where: { tenantId: context.tenantId, rfidUid: uid },
  });
  if (!student) {
    return fail("unknown_card", uid, "Kartu belum terdaftar. Daftarkan UID kartu di halaman Kode & ID.");
  }
  if (!(await canAccessStudent(context, student.id, "attendance"))) {
    return fail("no_access", uid, "Siswa pemilik kartu tidak dapat diakses oleh akun ini.");
  }

  const presence = await recordPresence({
    tenantId: context.tenantId,
    studentId: student.id,
    studentName: student.name,
    source: "staff",
    uid,
  });
  const presenceFields: ScanState = {
    presenceDirection: presence.direction,
    presenceAt: presence.scannedAt.toISOString(),
    presenceTooSoon: presence.tooSoon,
    presenceNotified: presence.notified,
  };

  const outcome = await recordRfidAttendance(student, { actorId: context.userId, source: "staff" });
  if (outcome.reason === "no_session") {
    return { ...fail("no_session", uid, `Tidak ada sesi untuk ${student.name} hari ini.`), ...presenceFields };
  }

  const quota = await prisma.studentPackage.aggregate({
    where: { tenantId: context.tenantId, studentId: student.id, status: "active" },
    _sum: { remainingQuota: true },
  });
  const base: ScanState = {
    uid,
    studentName: student.name,
    studentCode: student.code,
    quota: quota._sum.remainingQuota ?? 0,
    sessionLabel: outcome.sessionLabel,
    sessionStartsAt: outcome.sessionStartsAt?.toISOString(),
    sessionEndsAt: outcome.sessionEndsAt?.toISOString(),
    ...presenceFields,
    at: new Date().toISOString(),
  };

  if (outcome.reason === "already_present") {
    return { ...base, ok: true, reason: "already_present", message: "Kehadiran sudah tercatat sebelumnya." };
  }
  if (outcome.reason === "session_done") {
    return {
      ...base,
      ok: false,
      reason: "session_done",
      message: "Sesi sudah ditandai selesai. Ubah kehadiran lewat halaman Kelas & Sesi.",
    };
  }

  revalidatePath("/scan");
  revalidatePath("/classes");

  return {
    ...base,
    ok: true,
    reason: outcome.reason,
    message: outcome.reason === "updated" ? "Status kehadiran diperbarui menjadi hadir." : "Kehadiran berhasil dicatat.",
  };
}
