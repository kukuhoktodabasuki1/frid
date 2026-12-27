import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isTenantWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import { createTutor } from "@/app/actions/domain";


export const instant = false;

export default async function TutorsPage() {
  const context = await requirePermission(PERMISSIONS.TENANT_USER_READ);
  const branchFilter = isTenantWide(context)
    ? {}
    : { branchId: { in: context.branchIds.length ? context.branchIds : ["__none__"] } };
  const [tutors, subjects, branches] = await Promise.all([
    prisma.tutor.findMany({
      where: { tenantId: context.tenantId, user: { branchAssignments: { some: branchFilter } } },
      include: { user: true, subjects: { include: { subject: true } } },
    }),
    prisma.subject.findMany({ where: { tenantId: context.tenantId } }),
    prisma.branch.findMany({ where: { tenantId: context.tenantId } }),
  ]);
  const canCreate = context.permissions.includes(PERMISSIONS.TENANT_USER_CREATE);

  return (
    <div>
      <h1 className="text-2xl font-bold">Tutor</h1>
      <p className="mt-1 text-sm text-slate-500">Data tutor dan akun akses (kata sandi awal: tutor123).</p>
      {canCreate && (
        <form action={createTutor} className="mt-6 grid gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
          <input name="name" placeholder="Nama tutor" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <input name="email" type="email" placeholder="Email tutor" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <input name="bio" placeholder="Catatan/bio" className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2" />
          {!isTenantWide(context) && (
            <select name="branchId" className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">Tanpa cabang</option>
              {branches.filter((branch) => context.branchIds.includes(branch.id)).map((branch) => (
                <option key={branch.id} value={branch.id}>{branch.name}</option>
              ))}
            </select>
          )}
          <p className="text-xs text-slate-500 sm:col-span-2">Mapel: {subjects.map((subject) => subject.name).join(", ") || "-"}</p>
          <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white sm:col-span-2">Tambah tutor</button>
        </form>
      )}
      <section className="mt-6 grid gap-4 sm:grid-cols-2">
        {tutors.length === 0 && <p className="text-sm text-slate-500">Belum ada tutor.</p>}
        {tutors.map((tutor) => (
          <div key={tutor.id} className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="font-semibold">{tutor.user.name}</p>
            <p className="text-sm text-slate-500">{tutor.user.email}</p>
            <p className="mt-2 text-xs">Mapel: {tutor.subjects.map((ts) => ts.subject.name).join(", ") || "Belum diatur"}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
