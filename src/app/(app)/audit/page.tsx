import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isBranchWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";

export const instant = false;

function fmt(value: Date) {
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(value);
}

export default async function AuditPage() {
  const context = await requirePermission(PERMISSIONS.TENANT_SETTINGS_READ);
  if (!isBranchWide(context)) redirect("/dashboard?error=forbidden");
  const logs = await prisma.auditLog.findMany({
    where: { tenantId: context.tenantId },
    include: { actor: true },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return (
    <div>
      <h1 className="text-2xl font-bold">Access & Audit</h1>
      <p className="mt-1 text-sm text-slate-500">Jejak aksi penting (siapa, apa, kapan) untuk kebutuhan audit tenant.</p>

      <section className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr><th className="p-3">Waktu</th><th className="p-3">Aktor</th><th className="p-3">Aksi</th><th className="p-3">Entitas</th><th className="p-3">Detail</th></tr>
          </thead>
          <tbody>
            {logs.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={5}>Belum ada audit log.</td></tr>}
            {logs.map((log) => (
              <tr key={log.id} className="border-t border-slate-100 align-top">
                <td className="p-3 whitespace-nowrap text-xs text-slate-600">{fmt(log.createdAt)}</td>
                <td className="p-3 text-xs">{log.actor?.name || log.actor?.email || <span className="text-slate-400">sistem</span>}</td>
                <td className="p-3"><span className="rounded bg-slate-100 px-2 py-1 font-mono text-[11px] text-slate-700">{log.action}</span></td>
                <td className="p-3 text-xs text-slate-600">{log.entityType}<div className="font-mono text-[10px] text-slate-400">{log.entityId.slice(0, 16)}</div></td>
                <td className="p-3 max-w-md truncate text-xs text-slate-500" title={log.afterJson || log.beforeJson || ""}>{(log.afterJson || log.beforeJson || "-").slice(0, 120)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
