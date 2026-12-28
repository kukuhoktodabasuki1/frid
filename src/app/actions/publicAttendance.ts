"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { isValidRfidUid, normalizeRfidUid, recordRfidAttendance } from "@/lib/rfid";
import { recordPresence } from "@/lib/presence";
import type { ScanReason, ScanState } from "@/lib/scanTypes";

// Throttle sederhana per proses untuk mencegah spam scan kartu di kiosk publik.
const lastScanByCard = new Map<string, number>();
const THROTTLE_MS = 2500;

function fail(reason: ScanReason, message: string): ScanState {
  return { ok: false, reason, message, at: new Date().toISOString() };
}

export async function kioskScanRfidCard(_prev: ScanState, formData: FormData): Promise<ScanState> {
  const tenantSlug = String(formData.get("tenantSlug") || "").trim();
  const uid = normalizeRfidUid(formData.get("uid"));

  const tenant = tenantSlug
    ? await prisma.tenant.findFirst({ where: { slug: tenantSlug, status: "ACTIVE" } })
    : await prisma.tenant.findFirst({ where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" } });
  if (!tenant) return fail("invalid", "Kiosk belum dikonfigurasi untuk cabang ini.");

  if (!uid) return fail("invalid", "Kartu tidak terbaca. Tempelkan kartu ke reader sekali lagi.");
  if (!isValidRfidUid(uid)) return fail("invalid", "Format kartu tidak dikenali.");

  const now = Date.now();
  const key = `${tenant.id}:${uid}`;
  if (now - (lastScanByCard.get(key) ?? 0) < THROTTLE_MS) {
    return fail("throttled", "Terlalu cepat. Tunggu sebentar lalu tempel kartu lagi.");
  }
  lastScanByCard.set(key, now);
  if (lastScanByCard.size > 500) {
    for (const [cardKey, scannedAt] of lastScanByCard) {
      if (now - scannedAt > 60_000) lastScanByCard.delete(cardKey);
    }
  }

  const student = await prisma.student.findFirst({
    where: { tenantId: tenant.id, rfidUid: uid },
    select: { id: true, name: true, tenantId: true },
  });
  if (!student) {
    return fail("unknown_card", "Kartu belum terdaftar. Silakan hubungi admin.");
  }

  const presence = await recordPresence({
    tenantId: tenant.id,
    studentId: student.id,
    studentName: student.name,
    source: "kiosk",
    uid,
  });

  const outcome = await recordRfidAttendance(student, { actorId: null, source: "kiosk" });
  const base: ScanState = {
    studentName: student.name,
    presenceDirection: presence.direction,
    presenceAt: presence.scannedAt.toISOString(),
    presenceTooSoon: presence.tooSoon,
    presenceNotified: presence.notified,
    at: new Date().toISOString(),
  };

  switch (outcome.reason) {
    case "no_session":
      return { ...base, ok: false, reason: "no_session", message: "Belum ada sesi hari ini. Silakan hubungi admin." };
    case "session_done":
      return { ...base, ok: false, reason: "session_done", message: "Sesi sudah selesai. Silakan hubungi admin." };
    case "already_present":
      return { ...base, ok: true, reason: "already_present", message: "Kehadiran sudah tercatat sebelumnya." };
    case "updated":
      revalidatePath("/kiosk");
      revalidatePath("/scan");
      return { ...base, ok: true, reason: "updated", message: "Kehadiran diperbarui menjadi hadir." };
    case "checked_in":
      revalidatePath("/kiosk");
      revalidatePath("/scan");
      return { ...base, ok: true, reason: "checked_in", message: "Kehadiran berhasil dicatat." };
  }
}
