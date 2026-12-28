import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isBranchWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import { TENANT_STATUS_BADGE, TENANT_STATUS_TRANSITIONS } from "@/lib/tenantStatus";
import { changeTenantStatus, upsertTenantConfig } from "@/app/actions/tenantAdmin";

export const instant = false;

function fmt(value: Date) {
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(value);
}

export default async function TenantAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const context = await requirePermission(PERMISSIONS.TENANT_SETTINGS_READ);
  if (!isBranchWide(context)) redirect("/dashboard?error=forbidden");
  const { ok, error } = await searchParams;

  const [tenant, statusHistory, configs, configHistory, users] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: context.tenantId } }),
    prisma.tenantStatusHistory.findMany({ where: { tenantId: context.tenantId }, orderBy: { createdAt: "desc" }, take: 15 }),
    prisma.tenantConfig.findMany({ where: { tenantId: context.tenantId }, orderBy: { key: "asc" } }),
    prisma.tenantConfigHistory.findMany({ where: { tenantId: context.tenantId }, orderBy: { changedAt: "desc" }, take: 20 }),
    prisma.user.findMany({ where: { tenantId: context.tenantId }, select: { id: true, name: true } }),
  ]);

  const userName = new Map(users.map((user) => [user.id, user.name]));
  const canUpdateStatus = context.permissions.includes(PERMISSIONS.TENANT_ORGANIZATION_UPDATE);
  const canUpdateConfig = context.permissions.includes(PERMISSIONS.TENANT_SETTINGS_UPDATE);
  const nextStatuses = tenant ? TENANT_STATUS_TRANSITIONS[tenant.status] ?? [] : [];

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">Administrator</p>
        <h1 className="mt-1 text-2xl font-bold">Tenant &amp; Config</h1>
        <p className="mt-1 text-sm text-slate-500">
          Status tenant (dengan histori), konfigurasi berversi, enkripsi nilai rahasia, dan idempotency aksi.
        </p>
      </div>

      {ok && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{ok}</p>}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Status Tenant</h2>
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${TENANT_STATUS_BADGE[tenant?.status ?? ""] ?? "bg-slate-100 text-slate-600"}`}>
              {tenant?.status}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {tenant?.name} · slug <span className="font-mono">{tenant?.slug}</span>
          </p>
          {tenant?.suspensionReason && <p className="mt-1 text-xs text-amber-700">Alasan suspend: {tenant.suspensionReason}</p>}
          {tenant?.deactivationReason && <p className="mt-1 text-xs text-red-700">Alasan deaktivasi: {tenant.deactivationReason}</p>}

          {canUpdateStatus && nextStatuses.length > 0 && (
            <form action={changeTenantStatus} className="mt-4 space-y-2 border-t border-slate-100 pt-4">
              <input type="hidden" name="idempotencyKey" value={randomUUID()} />
              <div className="flex flex-wrap gap-2">
                <select name="status" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm">
                  {nextStatuses.map((status) => (
                    <option key={status} value={status}>{status}</option>
                  ))}
                </select>
                <input name="reference" placeholder="Referensi/tiket (opsional)" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
              </div>
              <input name="reason" placeholder="Alasan (wajib untuk suspend/deactivate)" className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
              <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Terapkan status</button>
            </form>
          )}
          {canUpdateStatus && nextStatuses.length === 0 && (
            <p className="mt-3 text-xs text-slate-500">Tidak ada transisi status yang tersedia.</p>
          )}

          <div className="mt-4 border-t border-slate-100 pt-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Histori status</p>
            <ul className="mt-2 space-y-1.5">
              {statusHistory.length === 0 && <li className="text-xs text-slate-500">Belum ada perubahan status.</li>}
              {statusHistory.map((item) => (
                <li key={item.id} className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                  <p className="font-medium">
                    {item.fromStatus ?? "(baru)"} → {item.toStatus}
                  </p>
                  <p className="text-slate-500">
                    {fmt(item.createdAt)}
                    {item.actorId ? ` · ${userName.get(item.actorId) ?? item.actorId}` : ""}
                    {item.reference ? ` · ref ${item.reference}` : ""}
                  </p>
                  {item.reason && <p className="mt-0.5 text-slate-600">{item.reason}</p>}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Set Konfigurasi</h2>
          <p className="mt-1 text-xs text-slate-500">
            Nilai rahasia dienkripsi AES-256-GCM dan selalu ditampilkan sebagai <span className="font-mono">***</span>.
          </p>
          {canUpdateConfig ? (
            <form action={upsertTenantConfig} className="mt-4 space-y-2">
              <input type="hidden" name="idempotencyKey" value={randomUUID()} />
              <input name="key" required placeholder="key (mis. late_fee_percent)" className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
              <input name="value" required placeholder='value (mis. 5 atau {"max": 10})' className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
              <label className="flex items-center gap-2 text-xs text-slate-600">
                <input type="checkbox" name="isSecret" value="1" /> Simpan sebagai rahasia (enkripsi)
              </label>
              <input name="reason" placeholder="Alasan perubahan (opsional)" className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
              <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Simpan konfigurasi</button>
            </form>
          ) : (
            <p className="mt-3 text-xs text-slate-500">Akun ini tidak memiliki izin mengubah konfigurasi.</p>
          )}

          <div className="mt-4 border-t border-slate-100 pt-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Config tersimpan</p>
            <ul className="mt-2 space-y-1.5">
              {configs.length === 0 && <li className="text-xs text-slate-500">Belum ada konfigurasi.</li>}
              {configs.map((config) => (
                <li key={config.id} className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                  <p className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold">{config.key}</span>
                    <span className="text-slate-400">v{config.version} · {config.source}</span>
                  </p>
                  <p className="mt-0.5 break-all text-slate-600">
                    {config.isSecret ? "*** (rahasia terenkripsi)" : config.value}
                  </p>
                  <p className="mt-0.5 text-slate-400">Diperbarui {fmt(config.updatedAt)}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">Histori Konfigurasi</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr><th className="p-3">Waktu</th><th className="p-3">Key</th><th className="p-3">Perubahan</th><th className="p-3">Oleh</th><th className="p-3">Alasan</th></tr>
            </thead>
            <tbody>
              {configHistory.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={5}>Belum ada histori.</td></tr>}
              {configHistory.map((entry) => (
                <tr key={entry.id} className="border-t border-slate-100 align-top">
                  <td className="whitespace-nowrap p-3 text-xs text-slate-600">{fmt(entry.changedAt)}</td>
                  <td className="p-3 font-mono text-xs">{entry.key}</td>
                  <td className="max-w-xs p-3 text-xs text-slate-600">
                    <span className="text-slate-400">{entry.oldValueMasked ?? "(baru)"}</span>
                    {" → "}
                    <span className="font-medium">{entry.newValueMasked}</span>
                  </td>
                  <td className="p-3 text-xs">{userName.get(entry.changedBy) ?? entry.changedBy}</td>
                  <td className="p-3 text-xs text-slate-500">{entry.reason ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
