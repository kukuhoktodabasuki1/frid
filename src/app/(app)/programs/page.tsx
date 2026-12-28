import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isBranchWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import { changeProgramStatus, createCourse, createCurriculum, createCurriculumVersion, createProgram } from "@/app/actions/catalog";

export const instant = false;

const PROGRAM_BADGE: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-600",
  ACTIVE: "bg-emerald-100 text-emerald-700",
  INACTIVE: "bg-amber-100 text-amber-700",
  ARCHIVED: "bg-slate-200 text-slate-500",
};

export default async function ProgramsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const context = await requirePermission(PERMISSIONS.TENANT_PROGRAM_READ);
  if (!isBranchWide(context)) redirect("/dashboard?error=forbidden");
  const { ok, error } = await searchParams;

  const [programs, curricula, subjects, periods] = await Promise.all([
    prisma.program.findMany({
      where: { tenantId: context.tenantId },
      include: {
        curriculum: true,
        academicPeriod: { include: { academicYear: true } },
        courses: { include: { subject: true }, orderBy: { code: "asc" } },
        _count: { select: { packages: true, studentPackages: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.curriculum.findMany({
      where: { tenantId: context.tenantId },
      include: { versions: { orderBy: { version: "desc" } }, _count: { select: { programs: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.subject.findMany({ where: { tenantId: context.tenantId, active: true }, orderBy: { name: "asc" } }),
    prisma.academicPeriod.findMany({
      where: { academicYear: { tenantId: context.tenantId } },
      include: { academicYear: true },
      orderBy: { startDate: "desc" },
      take: 50,
    }),
  ]);

  const canCreate = context.permissions.includes(PERMISSIONS.TENANT_PROGRAM_CREATE);
  const canUpdate = context.permissions.includes(PERMISSIONS.TENANT_PROGRAM_UPDATE);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">Akademik</p>
        <h1 className="mt-1 text-2xl font-bold">Program &amp; Kurikulum</h1>
        <p className="mt-1 text-sm text-slate-500">Katalog program, course per program, dan versi kurikulum.</p>
      </div>

      {ok && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{ok}</p>}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {canCreate && (
        <form action={createProgram} className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Tambah program</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input name="code" required placeholder="Kode (mis. PRG-SMP)" className="rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase" />
            <input name="name" required placeholder="Nama program" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input name="educationLevel" placeholder="Jenjang (SMP/SMA)" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input name="targetAudience" placeholder="Target peserta" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <select name="curriculumId" className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">Tanpa kurikulum</option>
              {curricula.map((curriculum) => <option key={curriculum.id} value={curriculum.id}>{curriculum.name}</option>)}
            </select>
            <select name="academicPeriodId" className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">Tanpa periode</option>
              {periods.map((period) => <option key={period.id} value={period.id}>{period.academicYear.name} · {period.name}</option>)}
            </select>
            <input name="description" placeholder="Deskripsi" className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2" />
          </div>
          <button className="mt-3 rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Simpan program</button>
        </form>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">Program ({programs.length})</h2>
        <div className="mt-4 space-y-3">
          {programs.length === 0 && <p className="text-sm text-slate-500">Belum ada program.</p>}
          {programs.map((program) => (
            <div key={program.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-medium">
                    {program.name}
                    <span className="ml-2 font-mono text-xs text-slate-500">{program.code}</span>
                    <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-semibold ${PROGRAM_BADGE[program.status] ?? "bg-slate-100 text-slate-600"}`}>{program.status}</span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {program.educationLevel || "-"}
                    {program.curriculum ? ` · kurikulum ${program.curriculum.name}` : ""}
                    {program.academicPeriod ? ` · ${program.academicPeriod.academicYear.name}/${program.academicPeriod.name}` : ""}
                    {` · ${program.courses.length} course · ${program._count.packages} paket · ${program._count.studentPackages} siswa`}
                  </p>
                  {program.description && <p className="mt-1 text-xs text-slate-600">{program.description}</p>}
                </div>
                {canUpdate && (
                  <form action={changeProgramStatus} className="flex gap-2">
                    <input type="hidden" name="id" value={program.id} />
                    <select name="status" defaultValue={program.status} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs">
                      <option value="DRAFT">DRAFT</option>
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="INACTIVE">INACTIVE</option>
                      <option value="ARCHIVED">ARCHIVED</option>
                    </select>
                    <button className="rounded-lg bg-slate-700 px-3 py-1.5 text-xs text-white">Ubah status</button>
                  </form>
                )}
              </div>

              <div className="mt-2 flex flex-wrap gap-1">
                {program.courses.map((course) => (
                  <span key={course.id} className="rounded-full bg-white px-2 py-1 text-[11px] ring-1 ring-slate-200">
                    {course.code} · {course.name}{course.subject ? ` (${course.subject.name})` : ""}
                  </span>
                ))}
              </div>

              {canCreate && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs font-medium text-teal-700">Tambah course</summary>
                  <form action={createCourse} className="mt-2 flex flex-wrap gap-2">
                    <input type="hidden" name="programId" value={program.id} />
                    <input name="code" required placeholder="Kode course" className="w-32 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs uppercase" />
                    <input name="name" required placeholder="Nama course" className="min-w-40 flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
                    <select name="subjectId" className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs">
                      <option value="">Tanpa mapel</option>
                      {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
                    </select>
                    <input name="durationMinutes" type="number" min="0" placeholder="Menit" className="w-20 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
                    <button className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs text-white">Tambah</button>
                  </form>
                </details>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">Kurikulum ({curricula.length})</h2>
        {canCreate && (
          <form action={createCurriculum} className="mt-3 flex flex-wrap gap-2 border-b border-slate-100 pb-4">
            <input name="code" required placeholder="Kode kurikulum" className="w-36 rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase" />
            <input name="name" required placeholder="Nama kurikulum" className="min-w-40 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input name="description" placeholder="Deskripsi" className="min-w-40 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Tambah kurikulum</button>
          </form>
        )}
        <div className="mt-4 space-y-3">
          {curricula.length === 0 && <p className="text-sm text-slate-500">Belum ada kurikulum.</p>}
          {curricula.map((curriculum) => (
            <div key={curriculum.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <p className="font-medium">
                {curriculum.name}
                <span className="ml-2 font-mono text-xs text-slate-500">{curriculum.code}</span>
                <span className="ml-2 text-xs text-slate-400">{curriculum._count.programs} program</span>
              </p>
              {curriculum.description && <p className="mt-1 text-xs text-slate-600">{curriculum.description}</p>}
              <div className="mt-2 flex flex-wrap gap-1">
                {curriculum.versions.length === 0 && <span className="text-xs text-slate-500">Belum ada versi.</span>}
                {curriculum.versions.map((version) => (
                  <span key={version.id} className="rounded-full bg-white px-2 py-1 text-[11px] ring-1 ring-slate-200">
                    v{version.version} · {version.isLocked ? "terkunci" : "draft"} · {version.createdAt.toISOString().slice(0, 10)}
                  </span>
                ))}
              </div>
              {canUpdate && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs font-medium text-teal-700">Tambah versi</summary>
                  <form action={createCurriculumVersion} className="mt-2 grid gap-2 sm:grid-cols-2">
                    <input type="hidden" name="curriculumId" value={curriculum.id} />
                    <textarea name="objectives" rows={3} placeholder="Tujuan pembelajaran (satu per baris)" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
                    <textarea name="topics" rows={3} placeholder="Topik (satu per baris)" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
                    <button className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs text-white sm:col-span-2 sm:w-40">Simpan versi</button>
                  </form>
                </details>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
