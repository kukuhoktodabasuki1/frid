import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { sessionWhere } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import { jakartaDayRange } from "@/lib/timezone";
import { scanRfidCard } from "@/app/actions/attendance";
import { ScanStation } from "@/components/ScanStation";

export const instant = false;

const ATTENDANCE_LABEL: Record<string, string> = {
  present: "Hadir",
  excused: "Izin",
  sick: "Sakit",
  absent: "Alpa",
};

const ATTENDANCE_CHIP: Record<string, string> = {
  present: "bg-emerald-100 text-emerald-800",
  excused: "bg-sky-100 text-sky-800",
  sick: "bg-amber-100 text-amber-800",
  absent: "bg-red-100 text-red-800",
};

function time(value: Date) {
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(value);
}

export default async function ScanPage() {
  const context = await requirePermission(PERMISSIONS.TENANT_ATTENDANCE_CREATE);
  const { start, end } = jakartaDayRange();
  const sessionFilter = await sessionWhere(context);

  const [sessions, recent] = await Promise.all([
    prisma.session.findMany({
      where: { ...sessionFilter, startsAt: { gte: start, lt: end }, status: { not: "canceled" } },
      include: {
        class: { include: { enrollments: { include: { student: true } } } },
        subject: true,
        tutor: { include: { user: true } },
        privateStudent: true,
        attendances: true,
      },
      orderBy: { startsAt: "asc" },
    }),
    prisma.sessionAttendance.findMany({
      where: { tenantId: context.tenantId, markedAt: { gte: start, lt: end }, session: sessionFilter },
      include: {
        student: true,
        session: { include: { class: true, subject: true } },
        markedBy: true,
      },
      orderBy: { markedAt: "desc" },
      take: 10,
    }),
  ]);

  const canManageCards = context.permissions.includes(PERMISSIONS.TENANT_STUDENT_UPDATE);
  const totalPresent = sessions.reduce(
    (sum, session) => sum + session.attendances.filter((attendance) => attendance.status === "present").length,
    0,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">Presensi</p>
          <h1 className="mt-1 text-2xl font-bold">Scan Kartu RFID</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Tempel kartu siswa ke reader USB. Kehadiran otomatis dicatat pada sesi terdekat hari ini.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm">
            <span className="text-slate-500">Hadir hari ini:</span>{" "}
            <span className="font-semibold text-emerald-700">{totalPresent}</span>
          </div>
          <a
            href="/kiosk"
            target="_blank"
            rel="noreferrer"
            className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
          >
            Buka mode kiosk
          </a>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <ScanStation action={scanRfidCard} canManageCards={canManageCards} />
        </div>

        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">Sesi hari ini</h2>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                {sessions.length}
              </span>
            </div>
            {sessions.length === 0 && (
              <p className="mt-3 rounded-xl border border-dashed border-slate-200 p-3 text-sm text-slate-500">
                Belum ada sesi hari ini.
              </p>
            )}
            <div className="mt-3 space-y-3">
              {sessions.map((session) => {
                const participants = session.class?.enrollments.map((enrollment) => enrollment.student) ??
                  (session.privateStudent ? [session.privateStudent] : []);
                const attendanceByStudent = new Map(
                  session.attendances.map((attendance) => [attendance.studentId, attendance.status]),
                );
                const label = session.class?.name || `Privat ${session.subject?.name || ""}`.trim() || "Sesi";
                return (
                  <div key={session.id} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{label}</p>
                        <p className="text-xs text-slate-500">
                          {time(session.startsAt)}–{time(session.endsAt)} WIB
                          {session.tutor?.user.name ? ` · ${session.tutor.user.name}` : ""}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          session.status === "done" ? "bg-slate-200 text-slate-600" : "bg-teal-100 text-teal-800"
                        }`}
                      >
                        {session.status === "done" ? "Selesai" : "Terjadwal"}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {participants.length === 0 && <span className="text-xs text-slate-400">Tanpa peserta</span>}
                      {participants.map((student) => {
                        const status = attendanceByStudent.get(student.id);
                        return (
                          <span
                            key={student.id}
                            className={`rounded-full px-2 py-0.5 text-[11px] ${
                              status ? ATTENDANCE_CHIP[status] ?? "bg-slate-100 text-slate-600" : "bg-white text-slate-500 ring-1 ring-slate-200"
                            }`}
                          >
                            {student.name}
                            {status ? ` · ${ATTENDANCE_LABEL[status] ?? status}` : " · Belum"}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold">Scan terbaru hari ini</h2>
            {recent.length === 0 && (
              <p className="mt-3 rounded-xl border border-dashed border-slate-200 p-3 text-sm text-slate-500">
                Belum ada kehadiran tercatat.
              </p>
            )}
            <ul className="mt-3 divide-y divide-slate-100">
              {recent.map((attendance) => (
                <li key={attendance.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{attendance.student.name}</p>
                    <p className="truncate text-xs text-slate-500">
                      {attendance.session.class?.name || `Privat ${attendance.session.subject?.name || ""}`.trim() || "Sesi"}
                      {" · "}
                      {time(attendance.markedAt)} WIB
                      {attendance.markedBy?.name ? ` · oleh ${attendance.markedBy.name}` : ""}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      ATTENDANCE_CHIP[attendance.status] ?? "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {ATTENDANCE_LABEL[attendance.status] ?? attendance.status}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
