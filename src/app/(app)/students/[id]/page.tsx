import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { canAccessStudent } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import { updateStudentStatus } from "@/app/actions/domain";
import {
  addStudentDocument,
  addStudentNote,
  deleteStudentDocument,
  deleteStudentNote,
  updateGuardian,
  updateStudentProfile,
} from "@/app/actions/studentProfile";

export const instant = false;

const STATUS_BADGE: Record<string, string> = {
  active: "bg-emerald-100 text-emerald-700",
  inactive: "bg-amber-100 text-amber-700",
  graduated: "bg-sky-100 text-sky-700",
  prospect: "bg-slate-100 text-slate-600",
};

function fmtDate(value: Date) {
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" }).format(value);
}

function fmtDateTime(value: Date) {
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(value);
}

export default async function StudentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const context = await requirePermission(PERMISSIONS.TENANT_STUDENT_READ);
  const { id } = await params;
  const { ok, error } = await searchParams;

  const student = await prisma.student.findFirst({
    where: { id, tenantId: context.tenantId },
    include: {
      branch: true,
      guardians: { include: { guardian: true } },
      studentPackages: { include: { package: true }, orderBy: { createdAt: "desc" } },
      notes: { orderBy: { createdAt: "desc" } },
      documents: { orderBy: { createdAt: "desc" } },
      statusHistory: { orderBy: { createdAt: "desc" } },
      presenceLogs: { orderBy: { scannedAt: "desc" }, take: 10 },
      invoices: { orderBy: { createdAt: "desc" }, take: 5 },
    },
  });
  if (!student) notFound();
  if (!(await canAccessStudent(context, student.id, "view"))) redirect("/dashboard?error=forbidden");

  const actorIds = [
    ...student.notes.map((note) => note.authorId),
    ...student.statusHistory.map((history) => history.changedBy),
  ].filter((value): value is string => Boolean(value));
  const actors = await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } });
  const actorName = new Map(actors.map((actor) => [actor.id, actor.name]));

  const canUpdateStudent = context.permissions.includes(PERMISSIONS.TENANT_STUDENT_UPDATE);
  const canUpdateGuardian = context.permissions.includes(PERMISSIONS.TENANT_GUARDIAN_UPDATE);
  const dob = student.dateOfBirth ? student.dateOfBirth.toISOString().slice(0, 10) : "";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/students" className="text-xs text-slate-500 hover:underline">← Kembali ke daftar siswa</Link>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-2xl font-bold">
            {student.name}
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_BADGE[student.status] ?? "bg-slate-100 text-slate-600"}`}>{student.status}</span>
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {student.code || "tanpa kode"} · {student.branch?.name ?? "tanpa cabang"} · {student.school || "-"} · {student.level || "-"}
            {student.rfidUid ? ` · kartu ${student.rfidUid}` : ""}
          </p>
        </div>
      </div>

      {ok && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{ok}</p>}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <div className="grid gap-6 lg:grid-cols-3">
        <form action={updateStudentProfile} className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <h2 className="font-semibold">Profil siswa</h2>
          <input type="hidden" name="id" value={student.id} />
          <fieldset disabled={!canUpdateStudent} className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block text-sm"><span className="text-slate-600">Nama *</span>
              <input name="name" required defaultValue={student.name} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
            </label>
            <label className="block text-sm"><span className="text-slate-600">Sekolah</span>
              <input name="school" defaultValue={student.school || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
            </label>
            <label className="block text-sm"><span className="text-slate-600">Jenjang</span>
              <input name="level" defaultValue={student.level || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
            </label>
            <label className="block text-sm"><span className="text-slate-600">Jenis kelamin</span>
              <select name="gender" defaultValue={student.gender || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50">
                <option value="">-</option>
                <option value="MALE">Laki-laki</option>
                <option value="FEMALE">Perempuan</option>
                <option value="OTHER">Lainnya</option>
              </select>
            </label>
            <label className="block text-sm"><span className="text-slate-600">Tanggal lahir</span>
              <input name="dateOfBirth" type="date" defaultValue={dob} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
            </label>
            <label className="block text-sm"><span className="text-slate-600">Telepon</span>
              <input name="phone" defaultValue={student.phone || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
            </label>
            <label className="block text-sm"><span className="text-slate-600">Email</span>
              <input name="email" type="email" defaultValue={student.email || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
            </label>
            <label className="block text-sm"><span className="text-slate-600">Nama orang tua</span>
              <input name="parentName" defaultValue={student.parentName || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
            </label>
            <label className="block text-sm sm:col-span-2"><span className="text-slate-600">Alamat</span>
              <input name="addressLine" defaultValue={student.addressLine || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
            </label>
            <label className="block text-sm"><span className="text-slate-600">Kota</span>
              <input name="city" defaultValue={student.city || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
            </label>
            <label className="block text-sm"><span className="text-slate-600">Provinsi</span>
              <input name="province" defaultValue={student.province || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
            </label>
            <label className="block text-sm"><span className="text-slate-600">Kode pos</span>
              <input name="postalCode" defaultValue={student.postalCode || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
            </label>
            <label className="block text-sm"><span className="text-slate-600">Foto URL</span>
              <input name="photoUrl" defaultValue={student.photoUrl || ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
            </label>
          </fieldset>
          {canUpdateStudent && <button className="mt-3 rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Simpan profil</button>}
        </form>

        <div className="space-y-6">
          <form action={updateStudentStatus} className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold">Status siswa</h2>
            <input type="hidden" name="id" value={student.id} />
            <select name="status" defaultValue={student.status} disabled={!canUpdateStudent} className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50">
              <option value="prospect">prospect</option>
              <option value="active">active</option>
              <option value="inactive">inactive</option>
              <option value="graduated">graduated</option>
            </select>
            <input name="reason" placeholder="Alasan (opsional)" disabled={!canUpdateStudent} className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
            {canUpdateStudent && <button className="mt-2 rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Ubah status</button>}
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold">Paket</h2>
            <ul className="mt-2 space-y-1.5">
              {student.studentPackages.length === 0 && <li className="text-xs text-slate-500">Belum ada paket.</li>}
              {student.studentPackages.map((item) => (
                <li key={item.id} className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                  <p className="font-medium">{item.package.name}</p>
                  <p className="text-slate-500">Sisa {item.remainingQuota}/{item.totalQuota} · {item.status} · sampai {fmtDate(item.expiresAt)}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">Wali / Orang tua ({student.guardians.length})</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {student.guardians.length === 0 && <p className="text-sm text-slate-500">Belum ada wali tertaut.</p>}
          {student.guardians.map((link) => (
            <form key={link.id} action={updateGuardian} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <input type="hidden" name="studentId" value={student.id} />
              <input type="hidden" name="id" value={link.guardian.id} />
              <fieldset disabled={!canUpdateGuardian} className="grid gap-2 sm:grid-cols-2">
                <input name="name" defaultValue={link.guardian.name} placeholder="Nama wali" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-white" />
                <input name="phone" defaultValue={link.guardian.phone || ""} placeholder="Telepon" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-white" />
                <input name="email" defaultValue={link.guardian.email || ""} placeholder="Email" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-white" />
                <input name="whatsapp" defaultValue={link.guardian.whatsapp || ""} placeholder="WhatsApp" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-white" />
                <input name="addressLine" defaultValue={link.guardian.addressLine || ""} placeholder="Alamat" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-white sm:col-span-2" />
                <input name="city" defaultValue={link.guardian.city || ""} placeholder="Kota" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-white" />
                <select name="relation" defaultValue={link.relation || "GUARDIAN"} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs disabled:bg-white">
                  <option value="FATHER">Ayah</option>
                  <option value="MOTHER">Ibu</option>
                  <option value="GUARDIAN">Wali</option>
                  <option value="OTHER">Lainnya</option>
                </select>
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input type="checkbox" name="isPrimary" value="1" defaultChecked={link.isPrimary} /> Wali utama
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input type="checkbox" name="isEmergencyContact" value="1" defaultChecked={link.guardian.isEmergencyContact} /> Kontak darurat
                </label>
              </fieldset>
              {canUpdateGuardian && <button className="mt-2 rounded-lg bg-teal-700 px-3 py-1.5 text-xs text-white">Simpan wali</button>}
            </form>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Catatan ({student.notes.length})</h2>
          {canUpdateStudent && (
            <form action={addStudentNote} className="mt-3 flex flex-col gap-2">
              <input type="hidden" name="id" value={student.id} />
              <textarea name="note" rows={2} required placeholder="Catatan perkembangan / akademik…" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
              <button className="self-start rounded-lg bg-slate-900 px-3 py-1.5 text-xs text-white">Tambah catatan</button>
            </form>
          )}
          <ul className="mt-3 space-y-2">
            {student.notes.length === 0 && <li className="text-xs text-slate-500">Belum ada catatan.</li>}
            {student.notes.map((note) => (
              <li key={note.id} className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                <p className="text-slate-700">{note.note}</p>
                <div className="mt-1 flex items-center justify-between text-slate-400">
                  <span>{note.authorId ? actorName.get(note.authorId) ?? "user" : "sistem"} · {fmtDateTime(note.createdAt)}</span>
                  {canUpdateStudent && (
                    <form action={deleteStudentNote}>
                      <input type="hidden" name="studentId" value={student.id} />
                      <input type="hidden" name="id" value={note.id} />
                      <button className="text-red-600 hover:underline">Hapus</button>
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Dokumen ({student.documents.length})</h2>
          {canUpdateStudent && (
            <form action={addStudentDocument} className="mt-3 grid gap-2 sm:grid-cols-2">
              <input type="hidden" name="id" value={student.id} />
              <select name="type" className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs">
                <option value="PROFILE">Profil</option>
                <option value="REGISTRATION">Pendaftaran</option>
                <option value="EDUCATIONAL">Akademik</option>
                <option value="OTHER">Lainnya</option>
              </select>
              <input name="fileName" required placeholder="Nama file" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
              <input name="fileUrl" required placeholder="URL file" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs sm:col-span-2" />
              <button className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs text-white sm:col-span-2 sm:w-32">Tambah dokumen</button>
            </form>
          )}
          <ul className="mt-3 space-y-1.5">
            {student.documents.length === 0 && <li className="text-xs text-slate-500">Belum ada dokumen.</li>}
            {student.documents.map((document) => (
              <li key={document.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                <span>
                  <span className="font-medium">{document.fileName}</span>
                  <span className="text-slate-400"> · {document.type}</span>
                  <a href={document.fileUrl} target="_blank" rel="noreferrer" className="ml-2 text-teal-700 hover:underline">buka</a>
                </span>
                {canUpdateStudent && (
                  <form action={deleteStudentDocument}>
                    <input type="hidden" name="studentId" value={student.id} />
                    <input type="hidden" name="id" value={document.id} />
                    <button className="text-red-600 hover:underline">Hapus</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">Riwayat status</h2>
        <ul className="mt-2 space-y-1.5">
          {student.statusHistory.length === 0 && <li className="text-xs text-slate-500">Belum ada riwayat.</li>}
          {student.statusHistory.map((history) => (
            <li key={history.id} className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
              <b>{history.fromStatus ?? "(baru)"} → {history.toStatus}</b>
              <span className="text-slate-500">
                {" · "}{fmtDateTime(history.createdAt)}
                {history.changedBy ? ` · ${actorName.get(history.changedBy) ?? "user"}` : ""}
                {history.reason ? ` · ${history.reason}` : ""}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">Kehadiran masuk/pulang (10 terakhir)</h2>
        <ul className="mt-2 flex flex-wrap gap-2">
          {student.presenceLogs.length === 0 && <li className="text-xs text-slate-500">Belum ada catatan masuk/pulang.</li>}
          {student.presenceLogs.map((log) => (
            <li key={log.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${log.direction === "IN" ? "bg-emerald-100 text-emerald-700" : "bg-indigo-100 text-indigo-700"}`}>
                {log.direction === "IN" ? "Masuk" : "Pulang"}
              </span>
              <span>{fmtDateTime(log.scannedAt)}</span>
              <span className="text-slate-400">{log.source}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
