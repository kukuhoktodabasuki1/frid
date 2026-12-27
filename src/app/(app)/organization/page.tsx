import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isBranchWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import { revalidatePath } from "next/cache";

export const instant = false;

async function updateOrganization(formData: FormData) {
  "use server";
  const context = await requirePermission(PERMISSIONS.TENANT_ORGANIZATION_UPDATE);
  const name = String(formData.get("name") || "").trim();
  const timezone = String(formData.get("timezone") || "").trim() || "Asia/Jakarta";
  if (!name) return;
  await prisma.tenant.update({ where: { id: context.tenantId }, data: { name, timezone } });
  await prisma.auditLog.create({
    data: { tenantId: context.tenantId, actorId: context.userId, action: "organization.update", entityType: "tenant", entityId: context.tenantId, afterJson: JSON.stringify({ name, timezone }) },
  });
  revalidatePath("/organization");
}

async function createBranch(formData: FormData) {
  "use server";
  const context = await requirePermission(PERMISSIONS.TENANT_BRANCH_CREATE);
  const name = String(formData.get("name") || "").trim();
  if (!name) return;
  const code = String(formData.get("code") || "").trim() || null;
  await prisma.branch.create({ data: { tenantId: context.tenantId, name, code } });
  await prisma.auditLog.create({
    data: { tenantId: context.tenantId, actorId: context.userId, action: "branch.create", entityType: "branch", entityId: name, afterJson: JSON.stringify({ name, code }) },
  });
  revalidatePath("/organization");
}

export default async function OrganizationPage() {
  const context = await requirePermission(PERMISSIONS.TENANT_ORGANIZATION_READ);
  if (!isBranchWide(context)) redirect("/dashboard?error=forbidden");
  const [tenant, branches, usersCount, studentsCount] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: context.tenantId } }),
    prisma.branch.findMany({ where: { tenantId: context.tenantId }, include: { _count: { select: { students: true, classes: true, userAssignments: true } } }, orderBy: { createdAt: "asc" } }),
    prisma.user.count({ where: { tenantId: context.tenantId } }),
    prisma.student.count({ where: { tenantId: context.tenantId } }),
  ]);
  const canUpdate = context.permissions.includes(PERMISSIONS.TENANT_ORGANIZATION_UPDATE);
  const canCreateBranch = context.permissions.includes(PERMISSIONS.TENANT_BRANCH_CREATE);

  return (
    <div>
      <h1 className="text-2xl font-bold">SaaS & Organization</h1>
      <p className="mt-1 text-sm text-slate-500">Profil tenant, cabang, dan ringkasan organisasi.</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5"><p className="text-xs text-slate-500">Cabang</p><p className="mt-2 text-2xl font-bold">{branches.length}</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-5"><p className="text-xs text-slate-500">Pengguna</p><p className="mt-2 text-2xl font-bold">{usersCount}</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-5"><p className="text-xs text-slate-500">Siswa</p><p className="mt-2 text-2xl font-bold">{studentsCount}</p></div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <form action={updateOrganization} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Profil Tenant</h2>
          <label className="block text-sm"><span className="text-slate-600">Nama organisasi</span>
            <input name="name" defaultValue={tenant?.name || ""} disabled={!canUpdate} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
          </label>
          <label className="block text-sm"><span className="text-slate-600">Slug</span>
            <input value={tenant?.slug || ""} disabled className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm" />
          </label>
          <label className="block text-sm"><span className="text-slate-600">Timezone</span>
            <input name="timezone" defaultValue={tenant?.timezone || "Asia/Jakarta"} disabled={!canUpdate} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
          </label>
          <p className="text-xs text-slate-500">Status: <span className="font-medium">{tenant?.status}</span></p>
          {canUpdate && <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Simpan profil</button>}
        </form>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Cabang</h2>
          <div className="mt-3 space-y-2">
            {branches.map((b) => (
              <div key={b.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
                <div>
                  <p className="font-medium">{b.name} {b.isDefault ? <span className="ml-1 rounded bg-teal-100 px-1.5 py-0.5 text-[10px] text-teal-700">Default</span> : null}</p>
                  <p className="text-xs text-slate-500">{b.code || "-"} · {b._count.students} siswa · {b._count.classes} kelas · {b._count.userAssignments} user</p>
                </div>
              </div>
            ))}
          </div>
          {canCreateBranch && (
            <form action={createBranch} className="mt-4 flex gap-2 border-t border-slate-100 pt-4">
              <input name="name" placeholder="Nama cabang baru" required className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <input name="code" placeholder="Kode" className="w-24 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <button className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-white">Tambah</button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
