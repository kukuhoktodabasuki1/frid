import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isTenantWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import { createClass, createSession, enrollStudent, markAttendance, markSessionDone } from "@/app/actions/domain";


export const instant = false;

function fmt(value: Date) {
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(value);
}

export default async function ClassesPage() {
  const context = await requirePermission(PERMISSIONS.TENANT_CLASS_READ);

  const branchFilter = isTenantWide(context)
    ? {}
    : { branchId: { in: context.branchIds.length ? context.branchIds : ["__none__"] } };
  const tutorFilter = context.tutorId && !isTenantWide(context) ? { tutorId: context.tutorId } : {};
  const studentFilter = isTenantWide(context)
    ? {}
    : context.studentId
      ? { id: context.studentId }
      : context.guardianId
        ? {
            id: {
              in: (
                await prisma.studentGuardian.findMany({
                  where: { tenantId: context.tenantId, guardianId: context.guardianId, status: "ACTIVE", canViewSchedule: true },
                  select: { studentId: true },
                })
              ).map((link) => link.studentId),
            },
          }
        : { branchId: { in: context.branchIds.length ? context.branchIds : ["__none__"] } };

  const [classes, students, tutors, subjects, sessions] = await Promise.all([
    prisma.class.findMany({
      where: { tenantId: context.tenantId, ...branchFilter, ...tutorFilter },
      include: {
        subject: true,
        tutor: { include: { user: true } },
        enrollments: {
          include: { student: true },
          where: isTenantWide(context) ? undefined : { student: studentFilter as object },
        },
      },
    }),
    prisma.student.findMany({ where: { tenantId: context.tenantId, status: "active", ...studentFilter } }),
    prisma.tutor.findMany({ where: { tenantId: context.tenantId }, include: { user: true } }),
    prisma.subject.findMany({ where: { tenantId: context.tenantId } }),
    prisma.session.findMany({
      where: { tenantId: context.tenantId, ...branchFilter, ...tutorFilter },
      include: {
        subject: true,
        tutor: { include: { user: true } },
        class: { include: { enrollments: { include: { student: true } } } },
        privateStudent: true,
        attendances: { include: { student: true } },
        notes: true,
      },
      orderBy: { startsAt: "desc" },
      take: 20,
    }),
  ]);

  const canCreateClass = context.permissions.includes(PERMISSIONS.TENANT_CLASS_CREATE);
  const canCreateSession = context.permissions.includes(PERMISSIONS.TENANT_SCHEDULE_CREATE);
  const canEnroll = context.permissions.includes(PERMISSIONS.TENANT_ENROLLMENT_CREATE);
  const canAttendance = context.permissions.includes(PERMISSIONS.TENANT_ATTENDANCE_CREATE);

  return (
    <div>
      <h1 className="text-2xl font-bold">Kelas &amp; Sesi</h1>
      <p className="mt-1 text-sm text-slate-500">Manajemen kelas, sesi, absensi, dan konsumsi kuota.</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {canCreateClass && (
          <form action={createClass} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold">Buat kelas</h2>
            <input name="name" placeholder="Nama kelas" required className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <div className="grid gap-3 sm:grid-cols-2">
              <select name="subjectId" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
                <option value="">Pilih mapel</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
              </select>
              <select name="tutorId" className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
                <option value="">Tanpa tutor</option>{tutors.map((tutor) => <option key={tutor.id} value={tutor.id}>{tutor.user.name}</option>)}
              </select>
              <select name="mode" className="rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="offline">Offline</option><option value="online">Online</option></select>
              <input name="capacity" type="number" min="1" defaultValue="10" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Simpan kelas</button>
          </form>
        )}

        {canCreateSession && (
          <form action={createSession} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold">Buat sesi</h2>
            <select name="classId" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">Sesi privat (tanpa kelas)</option>{classes.map((className) => <option key={className.id} value={className.id}>{className.name}</option>)}
            </select>
            <select name="subjectId" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">Pilih mapel</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
            </select>
            <div className="grid gap-3 sm:grid-cols-2">
              <input name="startsAt" type="datetime-local" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <input name="endsAt" type="datetime-local" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <select name="tutorId" className="rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="">Tanpa tutor</option>{tutors.map((tutor) => <option key={tutor.id} value={tutor.id}>{tutor.user.name}</option>)}</select>
              <select name="studentId" className="rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="">Tanpa siswa (kelas)</option>{students.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}</select>
              <input name="meetingUrl" placeholder="Link meeting (opsional)" className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2" />
            </div>
            <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Simpan sesi</button>
          </form>
        )}
      </div>

      <section className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm"><thead className="bg-slate-50 text-slate-500"><tr><th className="p-3">Kelas</th><th className="p-3">Mapel</th><th className="p-3">Tutor</th><th className="p-3">Peserta</th></tr></thead>
          <tbody>{classes.map((className) => (
            <tr key={className.id} className="border-t border-slate-100">
              <td className="p-3 font-medium">{className.name}</td>
              <td className="p-3">{className.subject.name}</td>
              <td className="p-3">{className.tutor?.user.name || "-"}</td>
              <td className="p-3">
                <div className="space-y-1">{className.enrollments.map((enrollment) => <div key={enrollment.id} className="text-xs">{enrollment.student.name}</div>)}</div>
                {canEnroll && (
                  <form action={enrollStudent} className="mt-2 flex gap-2">
                    <input type="hidden" name="classId" value={className.id} />
                    <select name="studentId" className="rounded border border-slate-300 px-2 py-1 text-xs"><option value="">+ Siswa</option>{students.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}</select>
                    <button className="text-xs underline">Tambah</button>
                  </form>
                )}
              </td>
            </tr>
          ))}</tbody>
        </table>
      </section>

      <section className="mt-6 space-y-4">
        <h2 className="text-lg font-semibold">Sesi terbaru</h2>
        {sessions.length === 0 && <p className="text-sm text-slate-500">Belum ada sesi.</p>}
        {sessions.map((session) => {
          const enrolled = session.class?.enrollments.map((e) => e.student) || (session.privateStudent ? [session.privateStudent] : []);
          return (
            <div key={session.id} className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{session.class?.name || `Privat ${session.subject?.name || ""}`}</p>
                  <p className="text-sm text-slate-500">{fmt(session.startsAt)} · {session.mode} · <span className="font-medium">{session.status}</span></p>
                </div>
                {session.meetingUrl && <a href={session.meetingUrl} target="_blank" className="text-sm underline">Link meeting</a>}
              </div>

              <div className="mt-4 space-y-2">
                {enrolled.length === 0 && <p className="text-sm text-slate-500">Tidak ada peserta terdaftar.</p>}
                {enrolled.map((student) => {
                  const attendance = session.attendances.find((a) => a.studentId === student.id);
                  return (
                    <div key={student.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                      <span>{student.name}</span>
                      {canAttendance && (
                        <form action={markAttendance} className="flex items-center gap-2">
                          <input type="hidden" name="sessionId" value={session.id} />
                          <input type="hidden" name="studentId" value={student.id} />
                          <select name="status" defaultValue={attendance?.status || "present"} className="rounded border border-slate-300 px-2 py-1 text-xs">
                            <option value="present">Hadir</option><option value="excused">Izin</option><option value="sick">Sakit</option><option value="absent">Alpa</option>
                          </select>
                          <button className="text-xs underline">Simpan</button>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>

              {canAttendance && session.status !== "done" && (
                <form action={markSessionDone} className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                  <input type="hidden" name="sessionId" value={session.id} />
                  <input name="summary" placeholder="Catatan sesi (opsional)" className="min-w-52 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <button className="rounded-lg bg-emerald-600 px-4 py-2 text-sm text-white">Tandai Selesai + Potong Kuota</button>
                </form>
              )}
              {session.notes.map((note) => <p key={note.id} className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Catatan: {note.summary}</p>)}
            </div>
          );
        })}
      </section>
    </div>
  );
}
