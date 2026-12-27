import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isBranchWide, isTenantWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import { getWorkflowConfig, stageClass, stageLabel, type Stage } from "@/lib/workflow";
import {
  convertLeadToStudent,
  createAdmissionLead,
  updateAdmissionLeadStatus,
} from "@/app/actions/admission";
import {
  updateAdmissionManagement,
  updateLeadManagement,
  updateRegistrationWorkflow,
} from "@/app/actions/workflow";

export const instant = false;

function formatDate(value: Date | string | null | undefined) {
  if (!value) return "-";
  const d = typeof value === "string" ? new Date(value) : value;
  return Number.isNaN(d.getTime()) ? "-" : d.toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" });
}

function toLocalInput(value: Date | null | undefined) {
  if (!value) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}T${pad(value.getHours())}:${pad(value.getMinutes())}`;
}

export default async function AdmissionsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const context = await requirePermission(PERMISSIONS.TENANT_LEAD_READ);
  if (!isBranchWide(context)) redirect("/dashboard?error=forbidden");
  const { ok, error } = await searchParams;

  const config = await getWorkflowConfig(context.tenantId);
  const canCreateLead = context.permissions.includes(PERMISSIONS.TENANT_LEAD_CREATE);
  const canUpdateLead = context.permissions.includes(PERMISSIONS.TENANT_LEAD_UPDATE);
  const canUpdateAdmission = context.permissions.includes(PERMISSIONS.TENANT_ADMISSION_UPDATE);
  const canApproveAdmission = context.permissions.includes(PERMISSIONS.TENANT_ADMISSION_APPROVE);
  const canUpdateRegistration = context.permissions.includes(PERMISSIONS.TENANT_REGISTRATION_UPDATE);
  const canCompleteRegistration = context.permissions.includes(PERMISSIONS.TENANT_REGISTRATION_COMPLETE);
  const canConfigure = context.permissions.includes(PERMISSIONS.TENANT_SETTINGS_UPDATE);
  const branchFilter = isTenantWide(context)
    ? {}
    : { OR: [{ branchId: { in: context.branchIds.length ? context.branchIds : ["__none__"] } }, { branchId: null }] };

  const [leads, branches, staff] = await Promise.all([
    prisma.admissionLead.findMany({
      where: { tenantId: context.tenantId, ...branchFilter },
      include: {
        branch: true,
        assignedTo: true,
        convertedStudent: true,
        events: { orderBy: { createdAt: "desc" }, take: 8 },
      },
      orderBy: { createdAt: "desc" },
      take: 150,
    }),
    prisma.branch.findMany({ where: { tenantId: context.tenantId } }),
    prisma.user.findMany({
      where: { tenantId: context.tenantId, status: "active" },
      select: { id: true, name: true, email: true },
      orderBy: { name: "asc" },
    }),
  ]);

  const countBy = (stages: Stage[], key: "lead" | "admission" | "registration") =>
    stages.map((s) => ({ ...s, count: leads.filter((l) => key === "lead" ? l.status === s.key : key === "admission" ? l.applicationStatus === s.key : l.registrationStatus === s.key).length }));
  const leadCounts = countBy(config.leadStages, "lead");
  const admissionCounts = countBy(config.admissionStages, "admission");
  const registrationCounts = countBy(config.registrationStages, "registration");
  const recentEvents = leads.flatMap((lead) =>
    lead.events.map((e) => ({ ...e, leadName: lead.name, leadCode: lead.code })),
  ).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 12);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">Admission &amp; Enrollment</p>
          <h1 className="mt-1 text-2xl font-bold">Lead, Admission &amp; Registration Workflow</h1>
          <p className="mt-1 text-sm text-slate-500">
            Alur terkonfigurasi per tenant: Lead Management → Admission Management → Registration Workflow.
          </p>
        </div>
        {canConfigure && (
          <Link
            href="/admin/workflows"
            className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-sm font-medium text-teal-800 hover:bg-teal-100"
          >
            Konfigurasi Tahapan
          </Link>
        )}
      </div>

      {ok && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{ok}</p>}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <div className="grid gap-4 md:grid-cols-3">
        {[
          { title: "Lead Management", items: leadCounts },
          { title: "Admission Management", items: admissionCounts },
          { title: "Registration Workflow", items: registrationCounts },
        ].map((block) => (
          <section key={block.title} className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold">{block.title}</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {block.items.map((item) => (
                <span key={item.key} className={`rounded-full px-2.5 py-1 text-xs font-medium ${stageClass(item.key)}`}>
                  {item.label}: {item.count}
                </span>
              ))}
            </div>
          </section>
        ))}
      </div>

      {canCreateLead && (
        <form action={createAdmissionLead} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-4">
          <input name="name" placeholder="Nama calon siswa" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <input name="code" placeholder="Kode prospek (opsional)" className="rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs uppercase" />
          <input name="phone" placeholder="No. HP/WA" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <input name="school" placeholder="Sekolah" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <input name="level" placeholder="Jenjang/kelas" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <select name="source" className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">Sumber (opsional)</option>
            <option value="walk_in">Walk-in</option>
            <option value="referral">Referensi</option>
            <option value="instagram">Instagram</option>
            <option value="website">Website</option>
            <option value="other">Lainnya</option>
          </select>
          <input name="sourceDetail" placeholder="Detail sumber" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <select name="status" className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            {config.leadStages.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
          <select name="assignedToId" className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">PIC (opsional)</option>
            {staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <input type="datetime-local" name="followUpAt" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <select name="branchId" className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">Cabang (opsional)</option>
            {(isTenantWide(context) ? branches : branches.filter((b) => context.branchIds.includes(b.id)))
              .map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <input name="notes" placeholder="Catatan" className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2" />
          <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white hover:bg-slate-800">Tambah prospek</button>
        </form>
      )}

      {/* 1. LEAD MANAGEMENT */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 bg-slate-50/70 px-5 py-3">
          <h2 className="font-semibold">1. Lead Management ({leads.length})</h2>
          <p className="text-xs text-slate-500">Tahapan: {config.leadStages.map((s) => s.label).join(" → ")}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="p-3">Prospek</th>
                <th className="p-3">Sumber / PIC</th>
                <th className="p-3">Tahap Lead</th>
                <th className="p-3">Follow-up</th>
                <th className="p-3">Detail &amp; Riwayat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {leads.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={5}>Belum ada prospek.</td></tr>}
              {leads.map((lead) => (
                <tr key={lead.id} className="align-top">
                  <td className="p-3">
                    <p className="font-medium">{lead.name}</p>
                    <p className="text-xs text-slate-500">
                      {[lead.code, lead.phone, lead.school, lead.level, lead.branch?.name].filter(Boolean).join(" · ") || "-"}
                    </p>
                  </td>
                  <td className="p-3 text-xs text-slate-600">
                    {[lead.source, lead.sourceDetail].filter(Boolean).join(" · ") || "-"}
                    {lead.assignedTo && <div>PIC: {lead.assignedTo.name}</div>}
                  </td>
                  <td className="p-3">
                    <span className={`inline-block rounded-full px-2 py-1 text-xs font-medium ${stageClass(lead.status)}`}>
                      {stageLabel(config.leadStages, lead.status)}
                    </span>
                    {canUpdateLead && !lead.convertedStudentId && (
                      <form action={updateAdmissionLeadStatus} className="mt-2 flex gap-1">
                        <input type="hidden" name="id" value={lead.id} />
                        <select name="status" defaultValue={lead.status} className="rounded border border-slate-300 px-2 py-1 text-xs">
                          {config.leadStages.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                        </select>
                        <button className="rounded bg-slate-100 px-2 py-1 text-xs hover:bg-slate-200">Simpan</button>
                      </form>
                    )}
                  </td>
                  <td className="p-3 text-xs text-slate-600">{formatDate(lead.followUpAt)}</td>
                  <td className="p-3">
                    <details className="text-xs">
                      <summary className="cursor-pointer font-medium text-teal-700">Kelola &amp; riwayat</summary>
                      {canUpdateLead && !lead.convertedStudentId && (
                        <form action={updateLeadManagement} className="mt-2 grid w-72 gap-2 rounded-lg border border-slate-100 p-2">
                          <input type="hidden" name="id" value={lead.id} />
                          <select name="status" defaultValue={lead.status} className="rounded border border-slate-300 px-2 py-1">
                            {config.leadStages.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                          </select>
                          <select name="assignedToId" defaultValue={lead.assignedToId || ""} className="rounded border border-slate-300 px-2 py-1">
                            <option value="">PIC belum ditugaskan</option>
                            {staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                          </select>
                          <input name="sourceDetail" defaultValue={lead.sourceDetail || ""} placeholder="Detail sumber" className="rounded border border-slate-300 px-2 py-1" />
                          <label className="text-slate-500">Follow-up</label>
                          <input type="datetime-local" name="followUpAt" defaultValue={toLocalInput(lead.followUpAt)} className="rounded border border-slate-300 px-2 py-1" />
                          <label className="text-slate-500">Trial</label>
                          <input type="datetime-local" name="trialAt" defaultValue={toLocalInput(lead.trialAt)} className="rounded border border-slate-300 px-2 py-1" />
                          <input name="eventNote" placeholder="Catatan perpindahan tahap" className="rounded border border-slate-300 px-2 py-1" />
                          <button className="rounded bg-slate-900 px-2 py-1 text-white">Simpan Lead</button>
                        </form>
                      )}
                      <ul className="mt-2 space-y-1 text-slate-500">
                        {lead.events.map((ev) => (
                          <li key={ev.id}>
                            <b className="uppercase">{ev.stage}</b>: {stageLabel(
                              ev.stage === "lead" ? config.leadStages : ev.stage === "admission" ? config.admissionStages : config.registrationStages,
                              ev.toStatus,
                            )}{" "}
                            · {formatDate(ev.createdAt)}
                          </li>
                        ))}
                      </ul>
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. ADMISSION MANAGEMENT */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 bg-slate-50/70 px-5 py-3">
          <h2 className="font-semibold">2. Admission Management ({leads.length})</h2>
          <p className="text-xs text-slate-500">
            Tahapan: {config.admissionStages.map((s) => s.label).join(" → ")}
            {config.requireApproval ? " · Persetujuan wajib untuk tahap akhir" : " · Persetujuan opsional"}
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="p-3">Prospek</th>
                <th className="p-3">Tahap Lead</th>
                <th className="p-3">Status Pendaftaran</th>
                <th className="p-3">Catatan Keputusan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {leads.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={4}>Belum ada pendaftaran.</td></tr>}
              {leads.map((lead) => (
                <tr key={lead.id} className="align-top">
                  <td className="p-3 font-medium">{lead.name}</td>
                  <td className="p-3"><span className={`rounded-full px-2 py-1 text-xs ${stageClass(lead.status)}`}>{stageLabel(config.leadStages, lead.status)}</span></td>
                  <td className="p-3">
                    <span className={`inline-block rounded-full px-2 py-1 text-xs font-medium ${stageClass(lead.applicationStatus)}`}>
                      {stageLabel(config.admissionStages, lead.applicationStatus)}
                    </span>
                    {canUpdateAdmission && (
                      <form action={updateAdmissionManagement} className="mt-2 flex flex-wrap gap-1">
                        <input type="hidden" name="id" value={lead.id} />
                        <select name="applicationStatus" defaultValue={lead.applicationStatus} className="rounded border border-slate-300 px-2 py-1 text-xs">
                          {config.admissionStages
                            .filter((s) => (canApproveAdmission || !["approved", "rejected"].includes(s.key)))
                            .map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                        </select>
                        <input name="decisionNote" defaultValue={lead.decisionNote || ""} placeholder="Alasan" className="w-32 rounded border border-slate-300 px-2 py-1 text-xs" />
                        <button className="rounded bg-slate-100 px-2 py-1 text-xs hover:bg-slate-200">Simpan</button>
                      </form>
                    )}
                  </td>
                  <td className="p-3 text-xs text-slate-600">{lead.decisionNote || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. REGISTRATION WORKFLOW */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 bg-slate-50/70 px-5 py-3">
          <h2 className="font-semibold">3. Registration Workflow ({leads.length})</h2>
          <p className="text-xs text-slate-500">
            Tahapan: {config.registrationStages.map((s) => s.label).join(" → ")}
            {config.autoCreateStudentOnEnroll ? " · Siswa dibuat otomatis saat selesai" : " · Konversi siswa manual"}
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="p-3">Prospek</th>
                <th className="p-3">Status Admission</th>
                <th className="p-3">Status Registrasi</th>
                <th className="p-3">Siswa / Tanggal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {leads.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={4}>Belum ada registrasi.</td></tr>}
              {leads.map((lead) => (
                <tr key={lead.id} className="align-top">
                  <td className="p-3 font-medium">{lead.name}</td>
                  <td className="p-3"><span className={`rounded-full px-2 py-1 text-xs ${stageClass(lead.applicationStatus)}`}>{stageLabel(config.admissionStages, lead.applicationStatus)}</span></td>
                  <td className="p-3">
                    <span className={`inline-block rounded-full px-2 py-1 text-xs font-medium ${stageClass(lead.registrationStatus)}`}>
                      {stageLabel(config.registrationStages, lead.registrationStatus)}
                    </span>
                    {canUpdateRegistration && !lead.convertedStudentId && (
                      <form action={updateRegistrationWorkflow} className="mt-2 flex flex-wrap gap-1">
                        <input type="hidden" name="id" value={lead.id} />
                        <select name="registrationStatus" defaultValue={lead.registrationStatus} className="rounded border border-slate-300 px-2 py-1 text-xs">
                          {config.registrationStages
                            .filter((s) => (canCompleteRegistration || s.key !== config.registrationStages[config.registrationStages.length - 1]?.key))
                            .map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                        </select>
                        <input name="registrationNote" placeholder="Catatan" className="w-28 rounded border border-slate-300 px-2 py-1 text-xs" />
                        <button className="rounded bg-teal-600 px-2 py-1 text-xs text-white">Proses</button>
                      </form>
                    )}
                    {canCompleteRegistration && !lead.convertedStudentId && (
                      <form action={convertLeadToStudent} className="mt-1">
                        <input type="hidden" name="id" value={lead.id} />
                        <button className="rounded bg-emerald-600 px-2 py-1 text-xs text-white">Konversi ke Siswa</button>
                      </form>
                    )}
                  </td>
                  <td className="p-3 text-xs text-slate-600">
                    {lead.convertedStudent ? <span className="font-medium text-emerald-700">Siswa: {lead.convertedStudent.name}</span> : "Belum jadi siswa"}
                    <div>{formatDate(lead.registeredAt)}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">Audit Perpindahan Tahapan</h2>
        {recentEvents.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">Belum ada aktivitas workflow.</p>
        ) : (
          <ul className="mt-3 space-y-1 text-xs text-slate-600">
            {recentEvents.map((ev) => (
              <li key={ev.id}>
                <b>{ev.leadName}</b> {ev.leadCode ? `(${ev.leadCode})` : ""} — <span className="uppercase">{ev.stage}</span>: {ev.toStatus}
                {ev.note ? ` · ${ev.note}` : ""} · {formatDate(ev.createdAt)}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
