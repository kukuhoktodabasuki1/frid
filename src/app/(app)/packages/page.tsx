import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { PERMISSIONS } from "@/lib/permissions";
import { createPackage } from "@/app/actions/domain";


export const instant = false;

export default async function PackagesPage() {
  const context = await requirePermission(PERMISSIONS.TENANT_PACKAGE_READ);
  const [packages, subjects] = await Promise.all([
    prisma.package.findMany({ where: { tenantId: context.tenantId }, include: { subject: true }, orderBy: { createdAt: "desc" } }),
    prisma.subject.findMany({ where: { tenantId: context.tenantId, active: true } }),
  ]);
  const canCreate = context.permissions.includes(PERMISSIONS.TENANT_PACKAGE_CREATE);

  return (
    <div>
      <h1 className="text-2xl font-bold">Paket Belajar</h1>
      <p className="mt-1 text-sm text-slate-500">Katalog paket dengan kuota sesi dan masa berlaku.</p>
      {canCreate && (
        <form action={createPackage} className="mt-6 grid gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-4">
          <input name="name" placeholder="Nama paket" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <select name="subjectId" className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">Mapel umum</option>
            {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
          </select>
          <select name="type" className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="regular">Reguler</option><option value="private">Privat</option><option value="group">Kelompok</option>
          </select>
          <select name="mode" className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="offline">Offline</option><option value="online">Online</option><option value="hybrid">Hybrid</option>
          </select>
          <input name="price" type="number" min="0" placeholder="Harga" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <input name="sessionQuota" type="number" min="1" defaultValue="8" placeholder="Kuota sesi" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <input name="validityDays" type="number" min="1" defaultValue="30" placeholder="Masa berlaku (hari)" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Tambah paket</button>
        </form>
      )}

      <section className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500"><tr><th className="p-3">Paket</th><th className="p-3">Mapel</th><th className="p-3">Harga</th><th className="p-3">Kuota</th><th className="p-3">Berlaku</th></tr></thead>
          <tbody>
            {packages.map((pkg) => (
              <tr key={pkg.id} className="border-t border-slate-100">
                <td className="p-3 font-medium">{pkg.name}<div className="text-xs text-slate-500">{pkg.type} · {pkg.mode}</div></td>
                <td className="p-3">{pkg.subject?.name || "Umum"}</td>
                <td className="p-3">{new Intl.NumberFormat("id-ID").format(pkg.price)}</td>
                <td className="p-3">{pkg.sessionQuota} sesi</td>
                <td className="p-3">{pkg.validityDays} hari</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
