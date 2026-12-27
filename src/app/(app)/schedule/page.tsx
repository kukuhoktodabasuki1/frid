import Link from "next/link";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { sessionWhere } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";

export const instant = false;

function fmt(value: Date) {
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(value);
}

export default async function SchedulePage() {
  const context = await requirePermission(PERMISSIONS.TENANT_SCHEDULE_READ);
  const scopeWhere = await sessionWhere(context);
  const now = new Date();
  const in14 = new Date(now.getTime() + 14 * 86400000);

  const [upcoming, recent] = await Promise.all([
    prisma.session.findMany({
      where: { ...scopeWhere, startsAt: { gte: now, lte: in14 } },
      include: { subject: true, tutor: { include: { user: true } }, class: true, privateStudent: true, branch: true },
      orderBy: { startsAt: "asc" },
      take: 50,
    }),
    prisma.session.findMany({
      where: { ...scopeWhere, startsAt: { lt: now } },
      include: { subject: true, tutor: { include: { user: true } }, class: true, privateStudent: true, branch: true },
      orderBy: { startsAt: "desc" },
      take: 20,
    }),
  ]);

  const canCreate = context.permissions.includes(PERMISSIONS.TENANT_SCHEDULE_CREATE);

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Scheduling</h1>
          <p className="mt-1 text-sm text-slate-500">Agenda sesi mendatang dan riwayat jadwal.</p>
        </div>
        {canCreate && <Link href="/classes" className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Buat sesi baru</Link>}
      </div>

      <section className="mt-6 rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 p-4">
          <h2 className="font-semibold">Mendatang (14 hari)</h2>
        </div>
        <div className="divide-y divide-slate-100">
          {upcoming.length === 0 && <p className="p-4 text-sm text-slate-500">Tidak ada sesi mendatang.</p>}
          {upcoming.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
              <div>
                <p className="font-medium">{s.class?.name || `Privat ${s.subject?.name || ""}`}{s.privateStudent ? ` - ${s.privateStudent.name}` : ""}</p>
                <p className="text-xs text-slate-500">{fmt(s.startsAt)} · {s.tutor?.user.name || "Tanpa tutor"} · {s.mode}{s.branch?.name ? ` · ${s.branch.name}` : ""}</p>
              </div>
              <span className={`rounded-full px-2 py-1 text-xs font-medium ${s.status === "scheduled" ? "bg-sky-100 text-sky-700" : s.status === "done" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{s.status}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-6 rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 p-4">
          <h2 className="font-semibold">Riwayat terbaru</h2>
        </div>
        <div className="divide-y divide-slate-100">
          {recent.length === 0 && <p className="p-4 text-sm text-slate-500">Belum ada riwayat.</p>}
          {recent.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
              <div>
                <p className="font-medium">{s.class?.name || `Privat ${s.subject?.name || ""}`}</p>
                <p className="text-xs text-slate-500">{fmt(s.startsAt)} · {s.tutor?.user.name || "-"}</p>
              </div>
              <span className={`rounded-full px-2 py-1 text-xs font-medium ${s.status === "done" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{s.status}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
