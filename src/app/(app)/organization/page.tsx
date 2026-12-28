import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isBranchWide, isTenantWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import {
  assignBranchStaff,
  changeBranchStatus,
  createBranch,
  endBranchStaffAssignment,
  updateBranch,
  updateOrganizationProfile,
} from "@/app/actions/organization";

export const instant = false;

const DAYS = [
  ["MON", "Senin"],
  ["TUE", "Selasa"],
  ["WED", "Rabu"],
  ["THU", "Kamis"],
  ["FRI", "Jumat"],
  ["SAT", "Sabtu"],
  ["SUN", "Minggu"],
] as const;

const STATUS_BADGE: Record<string, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-700",
  INACTIVE: "bg-amber-100 text-amber-700",
  CLOSED: "bg-slate-200 text-slate-600",
};

type OperatingHour = { day: string; open: string; close: string };

function parseHours(raw: string | null): OperatingHour[] {
  try {
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function brandColor(raw: string | null) {
  try {
    const parsed = JSON.parse(raw || "{}");
    return typeof parsed.color === "string" ? parsed.color : "#0f766e";
  } catch {
    return "#0f766e";
  }
}

export default async function OrganizationPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const context = await requirePermission(PERMISSIONS.TENANT_ORGANIZATION_READ);
  if (!isBranchWide(context)) redirect("/dashboard?error=forbidden");
  const { ok, error } = await searchParams;

  const branchFilter = isTenantWide(context) ? {} : { id: { in: context.branchIds } };
  const [tenant, branches, usersCount, studentsCount, users] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: context.tenantId } }),
    prisma.branch.findMany({
      where: { tenantId: context.tenantId, ...branchFilter },
      include: {
        _count: { select: { students: true, classes: true, userAssignments: true, classrooms: true } },
        userAssignments: { where: { status: "ACTIVE" }, include: { user: true }, orderBy: { startDate: "desc" } },
      },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    }),
    prisma.user.count({ where: { tenantId: context.tenantId } }),
    prisma.student.count({ where: { tenantId: context.tenantId } }),
    prisma.user.findMany({ where: { tenantId: context.tenantId, status: "active" }, orderBy: { name: "asc" } }),
  ]);

  const canUpdate = context.permissions.includes(PERMISSIONS.TENANT_ORGANIZATION_UPDATE);
  const canCreateBranch = context.permissions.includes(PERMISSIONS.TENANT_BRANCH_CREATE);
  const canUpdateBranch = context.permissions.includes(PERMISSIONS.TENANT_BRANCH_UPDATE);
  const canAssign = context.permissions.includes(PERMISSIONS.TENANT_ROLE_ASSIGN);
  const hours = parseHours(tenant?.defaultOperatingHours ?? "[]");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Organisasi &amp; Cabang</h1>
          <p className="mt-1 text-sm text-slate-500">Profil organisasi, jam operasional, branding, dan manajemen cabang.</p>
        </div>
        <div className="flex gap-2 text-sm">
          <Link href="/admin/classrooms" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 hover:bg-slate-50">Ruang Kelas</Link>
          <Link href="/academic" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 hover:bg-slate-50">Akademik</Link>
        </div>
      </div>

      {ok && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{ok}</p>}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5"><p className="text-xs text-slate-500">Cabang</p><p className="mt-2 text-2xl font-bold">{branches.length}</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-5"><p className="text-xs text-slate-500">Pengguna</p><p className="mt-2 text-2xl font-bold">{usersCount}</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-5"><p className="text-xs text-slate-500">Siswa</p><p className="mt-2 text-2xl font-bold">{studentsCount}</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-5"><p className="text-xs text-slate-500">Ruang kelas</p><p className="mt-2 text-2xl font-bold">{branches.reduce((sum, b) => sum + b._count.classrooms, 0)}</p></div>
      </div>

      <form action={updateOrganizationProfile} className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Profil Organisasi</h2>
          <span className="text-xs text-slate-500">
            Status tenant: <span className="font-medium">{tenant?.status}</span> · slug <span className="font-mono">{tenant?.slug}</span>
          </span>
        </div>

        <fieldset disabled={!canUpdate} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block text-sm"><span className="text-slate-600">Nama organisasi *</span>
            <input name="name" required defaultValue={tenant?.name || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
          </label>
          <label className="block text-sm"><span className="text-slate-600">Nama legal</span>
            <input name="legalName" defaultValue={tenant?.legalName || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
          </label>
          <label className="block text-sm"><span className="text-slate-600">Timezone</span>
            <input name="timezone" defaultValue={tenant?.timezone || "Asia/Jakarta"} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
          </label>
          <label className="block text-sm"><span className="text-slate-600">Email</span>
            <input name="email" type="email" defaultValue={tenant?.email || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
          </label>
          <label className="block text-sm"><span className="text-slate-600">Telepon</span>
            <input name="phone" defaultValue={tenant?.phone || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
          </label>
          <label className="block text-sm"><span className="text-slate-600">WhatsApp</span>
            <input name="whatsapp" defaultValue={tenant?.whatsapp || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
          </label>
          <label className="block text-sm"><span className="text-slate-600">Website</span>
            <input name="website" defaultValue={tenant?.website || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
          </label>
          <label className="block text-sm"><span className="text-slate-600">Contact person</span>
            <input name="contactPerson" defaultValue={tenant?.contactPerson || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
          </label>
          <label className="block text-sm"><span className="text-slate-600">No. registrasi usaha</span>
            <input name="registrationNumber" defaultValue={tenant?.registrationNumber || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
          </label>
          <label className="block text-sm sm:col-span-2"><span className="text-slate-600">Alamat</span>
            <input name="addressLine" defaultValue={tenant?.addressLine || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
          </label>
          <label className="block text-sm"><span className="text-slate-600">Kota</span>
            <input name="city" defaultValue={tenant?.city || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
          </label>
          <label className="block text-sm"><span className="text-slate-600">Provinsi</span>
            <input name="province" defaultValue={tenant?.province || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
          </label>
          <label className="block text-sm"><span className="text-slate-600">Kode pos</span>
            <input name="postalCode" defaultValue={tenant?.postalCode || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
          </label>
          <label className="block text-sm"><span className="text-slate-600">Negara</span>
            <input name="country" defaultValue={tenant?.country || "ID"} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
          </label>
          <label className="block text-sm"><span className="text-slate-600">Jenis usaha</span>
            <input name="businessType" defaultValue={tenant?.businessType || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
          </label>
          <label className="block text-sm"><span className="text-slate-600">Logo URL</span>
            <input name="logoUrl" defaultValue={tenant?.logoUrl || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
          </label>
          <label className="block text-sm"><span className="text-slate-600">Warna brand</span>
            <input name="brandColor" type="color" defaultValue={brandColor(tenant?.branding ?? "{}")} className="mt-1 h-10 w-full rounded-lg border border-slate-300 disabled:bg-slate-50" />
          </label>
          <label className="block text-sm sm:col-span-2"><span className="text-slate-600">Deskripsi</span>
            <input name="description" defaultValue={tenant?.description || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
          </label>
        </fieldset>

        <div className="mt-5 border-t border-slate-100 pt-4">
          <p className="text-sm font-medium text-slate-700">Jam operasional default</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {DAYS.map(([key, label]) => {
              const entry = hours.find((h) => h.day === key);
              return (
                <div key={key} className="flex items-center gap-2 text-sm">
                  <span className="w-14 shrink-0 text-slate-600">{label}</span>
                  <input name={`hours_${key}_open`} type="time" defaultValue={entry?.open || ""} disabled={!canUpdate} className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-xs disabled:bg-slate-50" />
                  <span className="text-slate-400">–</span>
                  <input name={`hours_${key}_close`} type="time" defaultValue={entry?.close || ""} disabled={!canUpdate} className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-xs disabled:bg-slate-50" />
                </div>
              );
            })}
          </div>
          <p className="mt-1 text-xs text-slate-500">Kosongkan jam bila hari tersebut tutup.</p>
        </div>

        {canUpdate && <button className="mt-5 rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Simpan profil</button>}
      </form>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Cabang ({branches.length})</h2>
          <p className="text-xs text-slate-500">Minimal satu cabang harus ACTIVE.</p>
        </div>

        <div className="mt-4 space-y-3">
          {branches.map((branch) => (
            <div key={branch.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-medium">
                    {branch.name}
                    {branch.isDefault && <span className="ml-2 rounded bg-teal-100 px-1.5 py-0.5 text-[10px] text-teal-700">DEFAULT</span>}
                    <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_BADGE[branch.status] ?? "bg-slate-100 text-slate-600"}`}>{branch.status}</span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {branch.code || "tanpa kode"} · {branch.timezone} · {branch._count.students} siswa · {branch._count.classes} kelas · {branch._count.classrooms} ruang · {branch._count.userAssignments} staff
                  </p>
                  {branch.statusReason && <p className="mt-1 text-xs text-amber-700">Alasan status: {branch.statusReason}</p>}
                </div>
                <div className="flex flex-wrap gap-1">
                  {branch.userAssignments.map((assignment) => (
                    <span key={assignment.id} className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-1 text-[11px] ring-1 ring-slate-200">
                      {assignment.user.name} · {assignment.role}
                      {canAssign && (
                        <form action={endBranchStaffAssignment}>
                          <input type="hidden" name="id" value={assignment.id} />
                          <button className="text-red-600 hover:underline" title="Akhiri penugasan">×</button>
                        </form>
                      )}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-4">
                {canUpdateBranch && (
                  <details className="min-w-0 flex-1">
                    <summary className="cursor-pointer text-xs font-medium text-teal-700">Edit cabang</summary>
                    <form action={updateBranch} className="mt-2 grid gap-2 sm:grid-cols-3">
                      <input type="hidden" name="id" value={branch.id} />
                      <input name="name" defaultValue={branch.name} placeholder="Nama" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
                      <input name="code" defaultValue={branch.code || ""} placeholder="Kode" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
                      <input name="timezone" defaultValue={branch.timezone} placeholder="Timezone" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
                      <input name="phone" defaultValue={branch.phone || ""} placeholder="Telepon" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
                      <input name="addressLine" defaultValue={branch.addressLine || ""} placeholder="Alamat" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs sm:col-span-2" />
                      <button className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs text-white sm:col-span-3 sm:w-32">Simpan cabang</button>
                    </form>
                  </details>
                )}

                {canUpdateBranch && (
                  <details className="min-w-0 flex-1">
                    <summary className="cursor-pointer text-xs font-medium text-teal-700">Ubah status</summary>
                    <form action={changeBranchStatus} className="mt-2 flex flex-wrap gap-2">
                      <input type="hidden" name="id" value={branch.id} />
                      <select name="status" defaultValue={branch.status} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
                        <option value="ACTIVE">ACTIVE</option>
                        <option value="INACTIVE">INACTIVE</option>
                        <option value="CLOSED">CLOSED</option>
                      </select>
                      <input name="statusReason" placeholder="Alasan (opsional)" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
                      <button className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs text-white">Terapkan</button>
                    </form>
                  </details>
                )}

                {canAssign && (
                  <details className="min-w-0 flex-1">
                    <summary className="cursor-pointer text-xs font-medium text-teal-700">Tugaskan staff</summary>
                    <form action={assignBranchStaff} className="mt-2 flex flex-wrap gap-2">
                      <input type="hidden" name="branchId" value={branch.id} />
                      <select name="userId" required className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
                        <option value="">Pilih pengguna</option>
                        {users.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
                      </select>
                      <input name="role" defaultValue="STAFF" placeholder="Role" className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
                      <button className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs text-white">Tugaskan</button>
                    </form>
                  </details>
                )}
              </div>
            </div>
          ))}
          {branches.length === 0 && <p className="text-sm text-slate-500">Belum ada cabang.</p>}
        </div>

        {canCreateBranch && (
          <form action={createBranch} className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            <input name="name" placeholder="Nama cabang baru" required className="min-w-40 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input name="code" placeholder="Kode" className="w-28 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input name="timezone" defaultValue="Asia/Jakarta" className="w-36 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Tambah cabang</button>
          </form>
        )}
      </section>
    </div>
  );
}
