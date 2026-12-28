import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isBranchWide, isTenantWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import { updateLeadCode, updateStudentCode, updateStudentRfid } from "@/app/actions/identifiers";

export const instant = false;

export default async function AdminIdentifiersPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const context = await requirePermission(PERMISSIONS.TENANT_STUDENT_UPDATE);
  if (!isBranchWide(context)) redirect("/dashboard?error=forbidden");
  const { ok, error } = await searchParams;

  const branchFilter = isTenantWide(context)
    ? {}
    : { branchId: { in: context.branchIds.length ? context.branchIds : ["__none__"] } };

  const [students, leads] = await Promise.all([
    prisma.student.findMany({
      where: { tenantId: context.tenantId, ...branchFilter },
      include: { branch: true },
      orderBy: [{ code: "asc" }, { name: "asc" }],
      take: 200,
    }),
    prisma.admissionLead.findMany({
      where: { tenantId: context.tenantId, ...branchFilter },
      include: { branch: true },
      orderBy: [{ createdAt: "desc" }],
      take: 200,
    }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">Administrator</p>
        <h1 className="mt-1 text-2xl font-bold">Edit Kode &amp; ID Unik</h1>
        <p className="mt-1 text-sm text-slate-500">
          ID internal (UUID/cuid) bersifat read-only untuk menjaga integritas relasi. Gunakan <b>Kode Unik</b> sebagai
          identitas bisnis yang dapat diedit pada siswa dan prospek admission. <b>UID RFID</b> menautkan kartu fisik
          siswa ke halaman Scan Kartu.
        </p>
      </div>

      {ok && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{ok}</p>}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 bg-slate-50/70 px-5 py-3">
          <h2 className="font-semibold">Siswa ({students.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="p-3">Nama</th>
                <th className="p-3">ID Internal (read-only)</th>
                <th className="p-3">Kode Unik</th>
                <th className="p-3">Kartu RFID</th>
                <th className="p-3">Cabang / Status</th>
                <th className="p-3">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {students.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={6}>Belum ada siswa.</td></tr>}
              {students.map((student) => (
                <tr key={student.id} className="align-top">
                  <td className="p-3 font-medium">{student.name}</td>
                  <td className="p-3 font-mono text-[11px] text-slate-500">{student.id}</td>
                  <td className="p-3">
                    <form action={updateStudentCode} className="flex flex-wrap gap-2">
                      <input type="hidden" name="id" value={student.id} />
                      <input
                        name="code"
                        defaultValue={student.code || ""}
                        placeholder="mis. SIS-2026-001"
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs uppercase sm:w-40"
                      />
                      <button className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs text-white hover:bg-slate-800">Simpan</button>
                    </form>
                  </td>
                  <td className="p-3">
                    <form action={updateStudentRfid} className="flex flex-wrap gap-2">
                      <input type="hidden" name="id" value={student.id} />
                      <input
                        name="rfidUid"
                        defaultValue={student.rfidUid || ""}
                        placeholder="mis. 04A1B2C3D4"
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs uppercase sm:w-36"
                      />
                      <button className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs text-white hover:bg-teal-800">Simpan</button>
                    </form>
                  </td>
                  <td className="p-3 text-xs text-slate-600">{[student.branch?.name, student.status].filter(Boolean).join(" · ") || "-"}</td>
                  <td className="p-3 text-xs text-slate-400 uppercase">
                    {student.code ? "Ber-kode" : "Tanpa kode"} · {student.rfidUid ? "Ber-kartu" : "Tanpa kartu"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 bg-slate-50/70 px-5 py-3">
          <h2 className="font-semibold">Prospek Admission ({leads.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="p-3">Nama</th>
                <th className="p-3">ID Internal (read-only)</th>
                <th className="p-3">Kode Unik</th>
                <th className="p-3">Cabang / Status</th>
                <th className="p-3">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {leads.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={5}>Belum ada prospek.</td></tr>}
              {leads.map((lead) => (
                <tr key={lead.id} className="align-top">
                  <td className="p-3 font-medium">{lead.name}</td>
                  <td className="p-3 font-mono text-[11px] text-slate-500">{lead.id}</td>
                  <td className="p-3">
                    <form action={updateLeadCode} className="flex gap-2">
                      <input type="hidden" name="id" value={lead.id} />
                      <input
                        name="code"
                        defaultValue={lead.code || ""}
                        placeholder="mis. PRS-2026-001"
                        className="w-40 rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs uppercase"
                      />
                      <button className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs text-white hover:bg-slate-800">Simpan</button>
                    </form>
                  </td>
                  <td className="p-3 text-xs text-slate-600">{[lead.branch?.name, lead.status].filter(Boolean).join(" · ") || "-"}</td>
                  <td className="p-3 text-xs text-slate-400 uppercase">{lead.code ? "Ber-kode" : "Belum diisi"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
