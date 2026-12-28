import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isTenantWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import { jakartaDayRange } from "@/lib/timezone";
import {
  cancelClassroomSchedule,
  changeClassroomStatus,
  createClassroom,
  createClassroomSchedule,
} from "@/app/actions/academic";

export const instant = false;

const CLASSROOM_BADGE: Record<string, string> = {
  AVAILABLE: "bg-emerald-100 text-emerald-700",
  MAINTENANCE: "bg-amber-100 text-amber-700",
  INACTIVE: "bg-slate-200 text-slate-600",
};

function fmt(value: Date) {
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(value);
}

function toLocalInput(value: Date) {
  return new Intl.DateTimeFormat("sv-SE", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  })
    .format(value)
    .replace(" ", "T");
}

export default async function ClassroomsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const context = await requirePermission(PERMISSIONS.TENANT_CLASS_READ);
  const { ok, error } = await searchParams;
  const scope = isTenantWide(context) ? {} : { branchId: { in: context.branchIds.length ? context.branchIds : ["__none__"] } };
  const { start } = jakartaDayRange();

  const [branches, classrooms] = await Promise.all([
    prisma.branch.findMany({
      where: { tenantId: context.tenantId, ...(isTenantWide(context) ? {} : { id: { in: context.branchIds } }) },
      orderBy: { name: "asc" },
    }),
    prisma.classroom.findMany({
      where: { tenantId: context.tenantId, ...scope },
      include: {
        branch: true,
        schedules: { where: { startAt: { gte: start } }, orderBy: { startAt: "asc" }, take: 10 },
      },
      orderBy: [{ branchId: "asc" }, { name: "asc" }],
    }),
  ]);

  const canCreate = context.permissions.includes(PERMISSIONS.TENANT_CLASS_CREATE);
  const canUpdate = context.permissions.includes(PERMISSIONS.TENANT_CLASS_UPDATE);
  const canSchedule = context.permissions.includes(PERMISSIONS.TENANT_SCHEDULE_CREATE);
  const canCancel = context.permissions.includes(PERMISSIONS.TENANT_SCHEDULE_UPDATE);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">Fasilitas</p>
        <h1 className="mt-1 text-2xl font-bold">Ruang Kelas &amp; Jadwal</h1>
        <p className="mt-1 text-sm text-slate-500">Kelola ruang, kapasitas, status, dan jadwal pemakaian dengan deteksi bentrok.</p>
      </div>

      {ok && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{ok}</p>}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {canCreate && (
        <form action={createClassroom} className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Tambah ruang kelas</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <select name="branchId" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">Pilih cabang</option>
              {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
            </select>
            <input name="code" required placeholder="Kode (mis. R-01)" className="rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase" />
            <input name="name" required placeholder="Nama ruang" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input name="capacity" type="number" min="1" defaultValue="10" placeholder="Kapasitas" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input name="type" placeholder="Tipe (opsional)" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input name="building" placeholder="Gedung" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input name="floor" placeholder="Lantai" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input name="locationLabel" placeholder="Label lokasi" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <button className="mt-3 rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Simpan ruang</button>
        </form>
      )}

      <section className="space-y-4">
        {classrooms.length === 0 && (
          <p className="rounded-xl border border-dashed border-slate-200 bg-white p-5 text-sm text-slate-500">Belum ada ruang kelas.</p>
        )}
        {classrooms.map((classroom) => (
          <div key={classroom.id} className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-semibold">
                  {classroom.name}
                  <span className="ml-2 font-mono text-xs text-slate-500">{classroom.code}</span>
                  <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-semibold ${CLASSROOM_BADGE[classroom.status] ?? "bg-slate-100 text-slate-600"}`}>{classroom.status}</span>
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {classroom.branch.name} · kapasitas {classroom.capacity}
                  {classroom.building ? ` · ${classroom.building}` : ""}
                  {classroom.floor ? ` lantai ${classroom.floor}` : ""}
                  {classroom.locationLabel ? ` · ${classroom.locationLabel}` : ""}
                </p>
                {classroom.statusReason && <p className="mt-1 text-xs text-amber-700">Catatan status: {classroom.statusReason}</p>}
              </div>
              {canUpdate && (
                <form action={changeClassroomStatus} className="flex flex-wrap gap-2">
                  <input type="hidden" name="id" value={classroom.id} />
                  <select name="status" defaultValue={classroom.status} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs">
                    <option value="AVAILABLE">AVAILABLE</option>
                    <option value="MAINTENANCE">MAINTENANCE</option>
                    <option value="INACTIVE">INACTIVE</option>
                  </select>
                  <input name="statusReason" placeholder="Alasan" className="w-32 rounded-lg border border-slate-300 px-2 py-1.5 text-xs" />
                  <button className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs text-white">Ubah status</button>
                </form>
              )}
            </div>

            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Jadwal mendatang</p>
                <ul className="mt-2 space-y-1.5">
                  {classroom.schedules.length === 0 && <li className="text-xs text-slate-500">Belum ada jadwal.</li>}
                  {classroom.schedules.map((schedule) => (
                    <li key={schedule.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                      <span className={schedule.status === "CANCELLED" ? "text-slate-400 line-through" : ""}>
                        <b>{schedule.title}</b> · {fmt(schedule.startAt)}–{new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(schedule.endAt)} WIB
                      </span>
                      {schedule.status === "ACTIVE" && canCancel ? (
                        <form action={cancelClassroomSchedule} className="flex shrink-0 items-center gap-1">
                          <input type="hidden" name="id" value={schedule.id} />
                          <input name="reason" placeholder="Alasan" className="w-24 rounded border border-slate-300 px-1.5 py-1 text-[11px]" />
                          <button className="text-red-600 hover:underline">Batal</button>
                        </form>
                      ) : (
                        <span className="shrink-0 text-slate-400">{schedule.status}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>

              {canSchedule && classroom.status !== "INACTIVE" && (
                <form action={createClassroomSchedule} className="rounded-xl border border-dashed border-slate-200 p-3">
                  <input type="hidden" name="classroomId" value={classroom.id} />
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Tambah jadwal</p>
                  <input name="title" required placeholder="Judul (mis. Matematika SMP)" className="mt-2 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <input name="startAt" type="datetime-local" required defaultValue={toLocalInput(new Date())} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs" />
                    <input name="endAt" type="datetime-local" required className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs" />
                  </div>
                  <button className="mt-2 rounded-lg bg-teal-700 px-3 py-1.5 text-xs text-white">Simpan jadwal</button>
                </form>
              )}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
