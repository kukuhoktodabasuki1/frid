import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isTenantWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import { assignPackage, createStudent, updateStudentStatus } from "@/app/actions/domain";
import { ROLES, type RoleKey } from "@/lib/roles";
import Link from "next/link";


export const instant = false;

export default async function StudentsPage() {
  const context = await requirePermission(PERMISSIONS.TENANT_STUDENT_READ);
  let studentFilter: object = {};
  if (!isTenantWide(context)) {
    if (context.studentId) studentFilter = { id: context.studentId };
    else if (context.guardianId) {
      const links = await prisma.studentGuardian.findMany({
        where: { tenantId: context.tenantId, guardianId: context.guardianId, status: "ACTIVE" },
        select: { studentId: true },
      });
      studentFilter = { id: { in: links.map((link) => link.studentId) } };
    } else {
      studentFilter = { branchId: { in: context.branchIds.length ? context.branchIds : ["__none__"] } };
    }
  }

  const [students, packages, branches] = await Promise.all([
    prisma.student.findMany({
      where: { tenantId: context.tenantId, ...studentFilter },
      include: { studentPackages: { include: { package: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.package.findMany({ where: { tenantId: context.tenantId, isActive: true } }),
    prisma.branch.findMany({ where: { tenantId: context.tenantId } }),
  ]);

  const canCreate = context.permissions.includes(PERMISSIONS.TENANT_STUDENT_CREATE);
  const canAssign = context.permissions.includes(PERMISSIONS.TENANT_INVOICE_CREATE);
  const canUpdate = context.permissions.includes(PERMISSIONS.TENANT_STUDENT_UPDATE);
  const staffRoles: RoleKey[] = [
    ROLES.ORGANIZATION_OWNER,
    ROLES.BRANCH_MANAGER,
    ROLES.ADMIN,
    ROLES.ACADEMIC_COORDINATOR,
  ];
  const isStaff = context.roles.some((role) => staffRoles.includes(role));

  return (
    <div>
      <h1 className="text-2xl font-bold">Siswa</h1>
      <p className="mt-1 text-sm text-slate-500">Data siswa, orang tua, dan paket yang dimiliki.</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        {canCreate && (
          <form action={createStudent} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
            <h2 className="font-semibold">Tambah siswa</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <input name="name" placeholder="Nama siswa" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <input name="code" placeholder="Kode siswa" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <input name="level" placeholder="Jenjang (SMP/SMA)" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <input name="school" placeholder="Sekolah" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <input name="phone" placeholder="Telepon" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <input name="parentName" placeholder="Nama orang tua" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              {isStaff && !isTenantWide(context) && (
                <select name="branchId" className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
                  <option value="">Tanpa cabang</option>
                  {branches
                    .filter((branch) => context.branchIds.includes(branch.id))
                    .map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                </select>
              )}
            </div>
            <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Simpan</button>
          </form>
        )}

        {canAssign && (
          <form action={assignPackage} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold">Assign paket</h2>
            <select name="studentId" required className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">Pilih siswa</option>
              {students.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}
            </select>
            <select name="packageId" required className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">Pilih paket</option>
              {packages.map((pkg) => <option key={pkg.id} value={pkg.id}>{pkg.name}</option>)}
            </select>
            <input name="startsAt" type="date" defaultValue={new Date().toISOString().slice(0, 10)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <button className="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Assign + Buat Invoice</button>
          </form>
        )}
      </div>

      <section className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr><th className="p-3">Siswa</th><th className="p-3">Status</th><th className="p-3">Paket</th>{canUpdate && <th className="p-3">Aksi</th>}</tr>
          </thead>
          <tbody>
            {students.map((student) => (
              <tr key={student.id} className="border-t border-slate-100">
                <td className="p-3">
                  <div className="font-medium">
                    <Link href={`/students/${student.id}`} className="text-teal-800 hover:underline">{student.name}</Link>
                  </div>
                  <div className="text-xs text-slate-500">{student.level || "-"} · {student.code || "-"}</div>
                </td>
                <td className="p-3">{student.status}</td>
                <td className="p-3">
                  {student.studentPackages.length === 0 ? <span className="text-slate-400">Belum ada</span> : student.studentPackages.map((sp) => (
                    <div key={sp.id} className="text-xs">{sp.package.name}: <b>{sp.remainingQuota}/{sp.totalQuota}</b> · {sp.status}</div>
                  ))}
                </td>
                {canUpdate && (
                  <td className="p-3">
                    <form action={updateStudentStatus} className="flex flex-wrap gap-2">
                      <input type="hidden" name="id" value={student.id} />
                      <select name="status" defaultValue={student.status} className="rounded border border-slate-300 px-2 py-1 text-xs">
                        <option value="active">active</option><option value="inactive">inactive</option><option value="graduated">graduated</option>
                      </select>
                      <button className="text-xs underline">Update</button>
                    </form>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
