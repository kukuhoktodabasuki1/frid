import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/guards";
import { isBranchWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import { getWorkflowConfig, stageClass, type Stage } from "@/lib/workflow";
import { saveWorkflowConfig } from "@/app/actions/workflow";

export const instant = false;

function toLines(stages: Stage[]) {
  return stages.map((s) => `${s.key}|${s.label}`).join("\n");
}

export default async function AdminWorkflowsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const context = await requirePermission(PERMISSIONS.TENANT_SETTINGS_UPDATE);
  if (!isBranchWide(context)) redirect("/dashboard?error=forbidden");
  const { ok, error } = await searchParams;
  const config = await getWorkflowConfig(context.tenantId);

  const blocks = [
    { key: "leadStages", title: "Lead Management", hint: "Tahapan prospek / funnel", stages: config.leadStages, required: true },
    { key: "admissionStages", title: "Admission Management", hint: "Tahapan pengajuan & persetujuan", stages: config.admissionStages, required: false },
    { key: "registrationStages", title: "Registration Workflow", hint: "Tahapan registrasi hingga menjadi siswa", stages: config.registrationStages, required: false },
  ];

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">Administrator</p>
        <h1 className="mt-1 text-2xl font-bold">Konfigurasi Workflow Admission</h1>
        <p className="mt-1 text-sm text-slate-500">
          Atur tahapan Lead Management, Admission Management, dan Registration Workflow untuk tenant ini.
         Format: <code className="rounded bg-slate-100 px-1">kunci|Label</code>, satu tahap per baris.
        </p>
      </div>

      {ok && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{ok}</p>}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <form action={saveWorkflowConfig} className="space-y-6">
        <div className="grid gap-5 lg:grid-cols-3">
          {blocks.map((block) => (
            <section key={block.key} className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="font-semibold">{block.title}</h2>
              <p className="mt-0.5 text-xs text-slate-500">{block.hint}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {block.stages.map((s, idx) => (
                  <span key={s.key} className={`rounded-full px-2 py-1 text-xs ${stageClass(s.key)}`}>
                    {idx + 1}. {s.label}
                  </span>
                ))}
              </div>
              <textarea
                name={block.key}
                defaultValue={toLines(block.stages)}
                rows={7}
                required
                spellCheck={false}
                className="mt-3 w-full rounded-lg border border-slate-300 p-2 font-mono text-xs"
              />
            </section>
          ))}
        </div>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Aturan Proses</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="requireApproval" defaultChecked={config.requireApproval} className="mt-0.5" />
              <span>
                <b>Persetujuan wajib</b>
                <span className="block text-xs text-slate-500">Tahap Disetujui / Ditolak hanya bisa dilakukan role dengan izin <code>tenant.admission.approve</code>.</span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="autoCreateStudentOnEnroll" defaultChecked={config.autoCreateStudentOnEnroll} className="mt-0.5" />
              <span>
                <b>Buat siswa otomatis saat registrasi selesai</b>
                <span className="block text-xs text-slate-500">Saat tahap akhir Registration Workflow dipilih, data prospek langsung dikonversi ke Student.</span>
              </span>
            </label>
          </div>
          <button className="mt-5 rounded-lg bg-slate-900 px-4 py-2 text-sm text-white hover:bg-slate-800">
            Simpan Konfigurasi
          </button>
        </section>
      </form>
    </div>
  );
}
