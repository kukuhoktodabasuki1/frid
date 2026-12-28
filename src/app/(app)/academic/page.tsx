import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isBranchWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import {
  changeAcademicPeriodStatus,
  changeAcademicYearStatus,
  createAcademicPeriod,
  createAcademicYear,
  createHoliday,
  deleteHoliday,
  upsertPolicy,
} from "@/app/actions/academic";

export const instant = false;

const YEAR_BADGE: Record<string, string> = {
  PLANNED: "bg-slate-100 text-slate-600",
  ACTIVE: "bg-emerald-100 text-emerald-700",
  ARCHIVED: "bg-slate-200 text-slate-500",
};

const PERIOD_BADGE: Record<string, string> = {
  PLANNED: "bg-slate-100 text-slate-600",
  ACTIVE: "bg-emerald-100 text-emerald-700",
  CLOSED: "bg-amber-100 text-amber-700",
};

function fmtDate(value: Date) {
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" }).format(value);
}

export default async function AcademicPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const context = await requirePermission(PERMISSIONS.TENANT_PROGRAM_READ);
  if (!isBranchWide(context)) redirect("/dashboard?error=forbidden");
  const { ok, error } = await searchParams;

  const [years, holidays, policies, branches] = await Promise.all([
    prisma.academicYear.findMany({
      where: { tenantId: context.tenantId },
      include: { periods: { orderBy: { startDate: "asc" } } },
      orderBy: [{ startDate: "desc" }],
    }),
    prisma.holiday.findMany({
      where: { tenantId: context.tenantId },
      include: { branch: true },
      orderBy: { startDate: "desc" },
      take: 30,
    }),
    prisma.organizationPolicy.findMany({
      where: { tenantId: context.tenantId },
      include: { history: { orderBy: { changedAt: "desc" }, take: 1 } },
      orderBy: { key: "asc" },
    }),
    prisma.branch.findMany({ where: { tenantId: context.tenantId }, orderBy: { name: "asc" } }),
  ]);

  const canProgram = context.permissions.includes(PERMISSIONS.TENANT_PROGRAM_CREATE);
  const canProgramUpdate = context.permissions.includes(PERMISSIONS.TENANT_PROGRAM_UPDATE);
  const canSettings = context.permissions.includes(PERMISSIONS.TENANT_SETTINGS_UPDATE);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">Akademik</p>
        <h1 className="mt-1 text-2xl font-bold">Konfigurasi Akademik</h1>
        <p className="mt-1 text-sm text-slate-500">Tahun ajaran, periode belajar, kalender hari libur, dan kebijakan organisasi.</p>
      </div>

      {ok && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{ok}</p>}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">Tahun Ajaran &amp; Periode</h2>
        {canProgram && (
          <form action={createAcademicYear} className="mt-3 flex flex-wrap gap-2 border-b border-slate-100 pb-4">
            <input name="name" required placeholder="mis. 2026/2027" className="min-w-36 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input name="startDate" type="date" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input name="endDate" type="date" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Tambah tahun ajaran</button>
          </form>
        )}

        <div className="mt-4 space-y-4">
          {years.length === 0 && <p className="text-sm text-slate-500">Belum ada tahun ajaran.</p>}
          {years.map((year) => (
            <div key={year.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-medium">
                    {year.name}
                    <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-semibold ${YEAR_BADGE[year.status] ?? "bg-slate-100 text-slate-600"}`}>{year.status}</span>
                  </p>
                  <p className="text-xs text-slate-500">{fmtDate(year.startDate)} – {fmtDate(year.endDate)}</p>
                </div>
                {canProgramUpdate && (
                  <form action={changeAcademicYearStatus} className="flex gap-2">
                    <input type="hidden" name="id" value={year.id} />
                    <select name="status" defaultValue={year.status} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs">
                      <option value="PLANNED">PLANNED</option>
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="ARCHIVED">ARCHIVED</option>
                    </select>
                    <button className="rounded-lg bg-slate-700 px-3 py-1.5 text-xs text-white">Ubah status</button>
                  </form>
                )}
              </div>

              <div className="mt-3 space-y-1.5">
                {year.periods.map((period) => (
                  <div key={period.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs ring-1 ring-slate-100">
                    <span>
                      <b>{period.name}</b> · {period.kind} · {fmtDate(period.startDate)} – {fmtDate(period.endDate)}
                      <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-semibold ${PERIOD_BADGE[period.status] ?? "bg-slate-100 text-slate-600"}`}>{period.status}</span>
                    </span>
                    {canProgramUpdate && (
                      <form action={changeAcademicPeriodStatus} className="flex items-center gap-1">
                        <input type="hidden" name="id" value={period.id} />
                        <select name="status" defaultValue={period.status} className="rounded border border-slate-300 px-1.5 py-1 text-[11px]">
                          <option value="PLANNED">PLANNED</option>
                          <option value="ACTIVE">ACTIVE</option>
                          <option value="CLOSED">CLOSED</option>
                        </select>
                        <button className="text-teal-700 hover:underline">Simpan</button>
                      </form>
                    )}
                  </div>
                ))}
              </div>

              {canProgram && (
                <form action={createAcademicPeriod} className="mt-2 flex flex-wrap gap-2">
                  <input type="hidden" name="academicYearId" value={year.id} />
                  <input name="name" required placeholder="Nama periode" className="min-w-28 flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
                  <select name="kind" className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs">
                    <option value="SEMESTER">Semester</option>
                    <option value="LEARNING_PERIOD">Periode belajar</option>
                  </select>
                  <input name="startDate" type="date" required className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs" />
                  <input name="endDate" type="date" required className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs" />
                  <button className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs text-white">Tambah periode</button>
                </form>
              )}
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Kalender Hari Libur</h2>
          {canSettings && (
            <form action={createHoliday} className="mt-3 grid gap-2 sm:grid-cols-2">
              <input name="name" required placeholder="Nama hari libur" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs sm:col-span-2" />
              <input name="startDate" type="date" required className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
              <input name="endDate" type="date" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
              <select name="branchId" className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs">
                <option value="">Semua cabang (organisasi)</option>
                {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </select>
              <label className="flex items-center gap-2 text-xs text-slate-600">
                <input type="checkbox" name="isRecurringYearly" value="1" /> Berulang tiap tahun
              </label>
              <button className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs text-white sm:col-span-2">Tambah hari libur</button>
            </form>
          )}
          <ul className="mt-3 space-y-1.5">
            {holidays.length === 0 && <li className="text-xs text-slate-500">Belum ada hari libur.</li>}
            {holidays.map((holiday) => (
              <li key={holiday.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                <span>
                  <b>{holiday.name}</b> · {fmtDate(holiday.startDate)}
                  {holiday.endDate.getTime() !== holiday.startDate.getTime() ? ` – ${fmtDate(holiday.endDate)}` : ""}
                  {" · "}{holiday.branch?.name ?? "Semua cabang"}
                  {holiday.isRecurringYearly ? " · berulang" : ""}
                </span>
                {canSettings && (
                  <form action={deleteHoliday}>
                    <input type="hidden" name="id" value={holiday.id} />
                    <button className="text-red-600 hover:underline">Hapus</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Kebijakan Organisasi</h2>
          <p className="mt-1 text-xs text-slate-500">Nilai disimpan sebagai teks; gunakan JSON bila perlu struktur.</p>
          {canSettings && (
            <form action={upsertPolicy} className="mt-3 space-y-2">
              <input name="key" required placeholder="Key (mis. late_fee_percent)" className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
              <input name="value" required placeholder='Nilai (mis. 5 atau {"max": 10})' className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
              <input name="reason" placeholder="Alasan perubahan (opsional)" className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
              <button className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs text-white">Simpan kebijakan</button>
            </form>
          )}
          <ul className="mt-3 space-y-1.5">
            {policies.length === 0 && <li className="text-xs text-slate-500">Belum ada kebijakan.</li>}
            {policies.map((policy) => (
              <li key={policy.id} className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                <p className="flex items-center justify-between gap-2">
                  <b className="font-mono">{policy.key}</b>
                  <span className="text-slate-400">v{policy.version}</span>
                </p>
                <p className="mt-0.5 break-all text-slate-600">{policy.value}</p>
                {policy.history[0] && (
                  <p className="mt-1 text-[11px] text-slate-400">
                    Diubah {fmtDate(policy.history[0].changedAt)}
                    {policy.history[0].reason ? ` · ${policy.history[0].reason}` : ""}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
