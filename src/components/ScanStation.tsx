"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { ScanReason, ScanState } from "@/lib/scanTypes";

const initialState: ScanState = {};

const HEADLINES: Record<ScanReason, string> = {
  checked_in: "Kehadiran tercatat",
  updated: "Kehadiran diperbarui",
  already_present: "Sudah tercatat hadir",
  unknown_card: "Kartu belum terdaftar",
  no_session: "Tidak ada sesi hari ini",
  session_done: "Sesi sudah selesai",
  no_access: "Akses ditolak",
  invalid: "Kartu tidak terbaca",
  throttled: "Terlalu cepat",
};

type Tone = "ok" | "warn" | "err";

function toneOf(state: ScanState): Tone {
  if (state.reason === "checked_in" || state.reason === "updated") return "ok";
  if (
    state.reason === "already_present" ||
    state.reason === "no_session" ||
    state.reason === "session_done" ||
    state.reason === "throttled"
  ) {
    return "warn";
  }
  return "err";
}

const TONE_STYLES: Record<Tone, { panel: string; badge: string; dot: string }> = {
  ok: {
    panel: "border-emerald-200 bg-emerald-50 text-emerald-950",
    badge: "bg-emerald-600 text-white",
    dot: "bg-emerald-500",
  },
  warn: {
    panel: "border-amber-200 bg-amber-50 text-amber-950",
    badge: "bg-amber-500 text-white",
    dot: "bg-amber-500",
  },
  err: {
    panel: "border-red-200 bg-red-50 text-red-950",
    badge: "bg-red-600 text-white",
    dot: "bg-red-500",
  },
};

let audioCtx: AudioContext | null = null;

function beep(tone: Tone) {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audioCtx ??= new Ctx();
    if (audioCtx.state === "suspended") void audioCtx.resume();
    const ctx = audioCtx;
    const duration = tone === "err" ? 0.32 : tone === "warn" ? 0.2 : 0.14;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = tone === "ok" ? 880 : tone === "warn" ? 560 : 240;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration + 0.02);
  } catch {
    // Audio hanya efek tambahan; abaikan bila browser memblokir.
  }
}

function fmtTime(iso?: string) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(new Date(iso));
}

function sessionTime(state: ScanState) {
  if (!state.sessionStartsAt) return "";
  return `${fmtTime(state.sessionStartsAt)}–${fmtTime(state.sessionEndsAt)} WIB`;
}

function initials(name?: string) {
  if (!name) return "?";
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function ScanStation({
  action,
  variant = "staff",
  canManageCards = false,
  tenantSlug,
  fill = false,
}: {
  action: (prev: ScanState, formData: FormData) => Promise<ScanState>;
  variant?: "staff" | "kiosk";
  canManageCards?: boolean;
  tenantSlug?: string;
  fill?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const [history, setHistory] = useState<ScanState[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastAt = useRef<string | null>(null);
  const router = useRouter();
  const kiosk = variant === "kiosk";
  const big = kiosk && fill;

  useEffect(() => {
    inputRef.current?.focus();
  }, [state, pending]);

  useEffect(() => {
    if (!state.at || state.at === lastAt.current) return;
    lastAt.current = state.at;
    setHistory((prev) => [state, ...prev].slice(0, kiosk ? 4 : 6));
    beep(toneOf(state));
    if (state.ok) router.refresh();
  }, [state, router, kiosk]);

  const tone = state.at ? toneOf(state) : null;
  const styles = tone ? TONE_STYLES[tone] : null;

  return (
    <section
      className={`rounded-2xl border border-slate-200 bg-white shadow-sm ${
        fill ? "flex flex-1 flex-col p-6 md:p-10" : kiosk ? "p-6 md:p-8" : "p-5 md:p-6"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={kiosk ? "text-lg font-bold" : "font-semibold"}>
          {kiosk ? "Scan Kehadiran" : "Stasiun Scan"}
        </h2>
        <span className="sensor-indicator">
          <span className="sensor-dot" /> Reader siap
        </span>
      </div>

      <div className={fill ? "flex flex-1 flex-col items-center justify-center py-8" : "mt-6 flex flex-col items-center"}>
        <div className={`relative flex items-center justify-center ${big ? "h-36 w-36 sm:h-44 sm:w-44" : kiosk ? "h-36 w-36" : "h-28 w-28"}`}>
          <span className="scan-pulse absolute inset-0 rounded-full bg-teal-500/15" />
          <span className="scan-pulse absolute inset-4 rounded-full bg-teal-500/20 [animation-delay:0.7s]" />
          <div
            className={`relative flex items-center justify-center rounded-full bg-teal-700 text-white shadow-lg shadow-teal-700/25 ${
              big ? "h-20 w-20 sm:h-28 sm:w-28" : kiosk ? "h-20 w-20" : "h-16 w-16"
            }`}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={big ? "h-10 w-10 sm:h-14 sm:w-14" : kiosk ? "h-10 w-10" : "h-8 w-8"} aria-hidden="true">
              <path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3" strokeLinecap="round" />
              <path d="M7 12h10M12 7v10" strokeLinecap="round" className="opacity-70" />
            </svg>
          </div>
        </div>

        <form action={formAction} className={fill ? "mx-auto mt-8 w-full max-w-2xl" : "mt-6 w-full"}>
          {tenantSlug && <input type="hidden" name="tenantSlug" value={tenantSlug} />}
          <label htmlFor="rfid-uid" className="sr-only">
            UID kartu RFID
          </label>
          <input
            id="rfid-uid"
            ref={inputRef}
            name="uid"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="done"
            placeholder="Tempel kartu ke reader…"
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.currentTarget.value.trim()) event.preventDefault();
            }}
            className={`w-full rounded-xl border-2 border-dashed border-teal-300 bg-teal-50/50 px-4 text-center font-mono uppercase tracking-[0.18em] text-slate-900 placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none ${
              big
                ? "py-5 text-xl placeholder:text-lg sm:py-6 sm:text-2xl sm:placeholder:text-xl"
                : kiosk
                  ? "py-5 text-xl placeholder:text-lg"
                  : "py-4 text-lg placeholder:text-base"
            }`}
          />
          <button type="submit" className="sr-only">
            Scan
          </button>
        </form>
        <p className="mt-2 text-center text-xs text-slate-500">
          Kartu terbaca otomatis sebagai teks + Enter. Klik area ini bila kolom tidak fokus.
        </p>
      </div>

      <div className="mt-5" aria-live="polite">
        {pending && (
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
            <span className="h-3 w-3 animate-pulse rounded-full bg-teal-500" />
            Membaca kartu…
          </div>
        )}

        {!pending && state.at && styles && tone && (
          <div className={`rounded-xl border px-4 py-4 ${styles.panel}`}>
            <div className="flex items-start gap-3">
              {state.studentName ? (
                <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold ${styles.badge}`}>
                  {initials(state.studentName)}
                </div>
              ) : (
                <div className={`mt-1 h-3 w-3 shrink-0 rounded-full ${styles.dot}`} />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{state.reason ? HEADLINES[state.reason] : "Hasil scan"}</p>
                {state.studentName && (
                  <p className={`mt-0.5 truncate font-bold leading-tight ${big ? "text-3xl" : kiosk ? "text-2xl" : "text-lg"}`}>
                    {state.studentName}
                    {!kiosk && state.studentCode && (
                      <span className="ml-2 align-middle font-mono text-xs font-medium opacity-70">{state.studentCode}</span>
                    )}
                  </p>
                )}
                {!kiosk && state.sessionLabel && (
                  <p className="mt-1 text-sm">
                    {state.sessionLabel} · {sessionTime(state)}
                  </p>
                )}
                <p className={`mt-1 opacity-80 ${kiosk ? "text-base" : "text-sm"}`}>{state.message}</p>
                {state.presenceDirection && (
                  <div
                    className={`mt-2 inline-flex flex-wrap items-center gap-2 rounded-full px-3 py-1 font-semibold ${
                      state.presenceDirection === "IN" ? "bg-teal-100 text-teal-800" : "bg-indigo-100 text-indigo-800"
                    } ${kiosk ? "text-sm" : "text-xs"}`}
                  >
                    <span>{state.presenceDirection === "IN" ? "Masuk" : "Pulang"}</span>
                    <span className="font-mono">{fmtTime(state.presenceAt)} WIB</span>
                    {state.presenceTooSoon && (
                      <span className="font-normal opacity-70">· terlalu cepat, belum dicatat ulang</span>
                    )}
                  </div>
                )}
                {!kiosk && (
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs opacity-70">
                    {typeof state.quota === "number" && <span>Sisa kuota: {state.quota} sesi</span>}
                    {state.uid && <span className="font-mono">UID: {state.uid}</span>}
                  </div>
                )}
                {state.reason === "unknown_card" && canManageCards && (
                  <Link href="/admin/identifiers" className="mt-2 inline-block text-xs font-semibold underline">
                    Buka halaman Kode &amp; ID untuk mendaftarkan kartu →
                  </Link>
                )}
              </div>
            </div>
          </div>
        )}

        {!pending && !state.at && (
          <div className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-sm text-slate-500">
            {kiosk ? "Tempelkan kartu siswa untuk mencatat kehadiran." : "Hasil scan terakhir akan tampil di sini."}
          </div>
        )}
      </div>

      {history.length > 0 && (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            {kiosk ? "Scan terakhir" : "Riwayat scan sesi ini"}
          </p>
          <ul className="mt-2 space-y-1.5">
            {history.map((item) => {
              const itemTone = toneOf(item);
              return (
                <li key={item.at} className="flex items-center gap-2 text-xs text-slate-600">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${TONE_STYLES[itemTone].dot}`} />
                  <span className="font-mono text-slate-400">{fmtTime(item.at)}</span>
                  <span className="truncate">
                    {item.studentName ? `${item.studentName} · ` : ""}
                    {item.reason ? HEADLINES[item.reason] : "Scan"}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
