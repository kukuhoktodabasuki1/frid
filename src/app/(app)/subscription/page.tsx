import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isBranchWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import {
  acknowledgeUsageAlert,
  cancelSubscription,
  changeSubscriptionPlan,
  recordUsage,
  renewSubscription,
} from "@/app/actions/subscription";

export const instant = false;

const SUB_BADGE: Record<string, string> = {
  TRIAL: "bg-sky-100 text-sky-700",
  ACTIVE: "bg-emerald-100 text-emerald-700",
  PAST_DUE: "bg-amber-100 text-amber-700",
  CANCELED: "bg-slate-200 text-slate-600",
  EXPIRED: "bg-red-100 text-red-700",
};

const ALERT_BADGE: Record<string, string> = {
  OPEN: "bg-red-100 text-red-700",
  ACKNOWLEDGED: "bg-slate-200 text-slate-600",
  CLOSED: "bg-slate-100 text-slate-500",
};

function fmtDate(value: Date) {
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" }).format(value);
}

function fmtDateTime(value: Date) {
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(value);
}

function fmtNumber(value: number) {
  return new Intl.NumberFormat("id-ID").format(value);
}

function parseLimits(raw: string | null | undefined): Record<string, number> {
  try {
    const parsed = JSON.parse(raw || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return Object.fromEntries(
        Object.entries(parsed).filter((entry): entry is [string, number] => typeof entry[1] === "number"),
      );
    }
  } catch {
    // abaikan
  }
  return {};
}

function barColor(percent: number) {
  if (percent >= 100) return "bg-red-500";
  if (percent >= 80) return "bg-amber-500";
  return "bg-emerald-500";
}

export default async function SubscriptionPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const context = await requirePermission(PERMISSIONS.TENANT_SETTINGS_READ);
  if (!isBranchWide(context)) redirect("/dashboard?error=forbidden");
  const { ok, error } = await searchParams;

  const [subscription, plans, metrics, alerts] = await Promise.all([
    prisma.tenantSubscription.findUnique({
      where: { tenantId: context.tenantId },
      include: { plan: true, pendingPlan: true },
    }),
    prisma.subscriptionPlan.findMany({ where: { isActive: true }, orderBy: [{ tier: "asc" }, { code: "asc" }] }),
    prisma.tenantUsageMetric.findMany({
      where: { tenantId: context.tenantId },
      orderBy: [{ periodStart: "desc" }, { metricKey: "asc" }],
      take: 50,
    }),
    prisma.tenantUsageAlert.findMany({
      where: { tenantId: context.tenantId },
      orderBy: [{ status: "asc" }, { triggeredAt: "desc" }],
      take: 20,
    }),
  ]);

  const canUpdate = context.permissions.includes(PERMISSIONS.TENANT_SETTINGS_UPDATE);
  const latestByMetric = new Map<string, (typeof metrics)[number]>();
  for (const metric of metrics) {
    const current = latestByMetric.get(metric.metricKey);
    if (!current || metric.periodStart > current.periodStart) latestByMetric.set(metric.metricKey, metric);
  }
  const openAlerts = alerts.filter((alert) => alert.status === "OPEN");

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">SaaS</p>
        <h1 className="mt-1 text-2xl font-bold">Langganan &amp; Usage</h1>
        <p className="mt-1 text-sm text-slate-500">Plan aktif, pemakaian periode berjalan, alert limit, dan katalog plan.</p>
      </div>

      {ok && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{ok}</p>}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Langganan Saat Ini</h2>
            {subscription && (
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${SUB_BADGE[subscription.status] ?? "bg-slate-100 text-slate-600"}`}>
                {subscription.status}
              </span>
            )}
          </div>
          {subscription ? (
            <>
              <p className="mt-3 text-xl font-bold">
                {subscription.plan.name}{" "}
                <span className="align-middle text-xs font-medium uppercase text-slate-400">{subscription.plan.tier}</span>
              </p>
              <p className="text-xs text-slate-500">
                {fmtDate(subscription.periodStart)} – {fmtDate(subscription.periodEnd)} · {subscription.billingCycle}
              </p>
              {subscription.cancelAtPeriodEnd && (
                <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
                  Dibatalkan: langganan berhenti di akhir periode.
                </p>
              )}
              {subscription.pendingPlan && (
                <p className="mt-2 rounded-lg bg-sky-50 p-2 text-xs text-sky-800">
                  Plan berikutnya: <b>{subscription.pendingPlan.name}</b>
                  {subscription.pendingChangeAt ? ` mulai ${fmtDate(subscription.pendingChangeAt)}` : ""}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {canUpdate && !subscription.cancelAtPeriodEnd && (
                  <form action={cancelSubscription}>
                    <button className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs text-amber-800 hover:bg-amber-50">
                      Batalkan di akhir periode
                    </button>
                  </form>
                )}
                {canUpdate && (
                  <form action={renewSubscription}>
                    <button className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs text-white hover:bg-teal-800">
                      Perpanjang periode
                    </button>
                  </form>
                )}
              </div>
            </>
          ) : (
            <p className="mt-3 text-sm text-slate-500">Belum berlangganan. Pilih salah satu plan di bawah.</p>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">Pemakaian Periode Berjalan</h2>
            {openAlerts.length > 0 && (
              <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                {openAlerts.length} alert
              </span>
            )}
          </div>
          {latestByMetric.size === 0 && <p className="mt-3 text-sm text-slate-500">Belum ada data pemakaian.</p>}
          <div className="mt-3 space-y-3">
            {[...latestByMetric.values()].map((metric) => {
              const percent = metric.limitValue && metric.limitValue > 0 ? (metric.usedValue / metric.limitValue) * 100 : null;
              return (
                <div key={metric.id}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">{metric.metricKey}</span>
                    <span className="text-slate-500">
                      {fmtNumber(metric.usedValue)}
                      {metric.limitValue ? ` / ${fmtNumber(metric.limitValue)}` : ""}
                      {percent !== null ? ` (${Math.round(percent)}%)` : ""}
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                    {percent !== null && (
                      <div className={`h-full rounded-full ${barColor(percent)}`} style={{ width: `${Math.min(100, percent)}%` }} />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {canUpdate && (
            <form action={recordUsage} className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
              <input name="metricKey" required placeholder="metric (mis. students)" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
              <input name="usedValue" type="number" min="0" step="any" required placeholder="terpakai" className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
              <input name="limitValue" type="number" min="0" step="any" placeholder="limit (opsional)" className="w-28 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
              <button className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs text-white">Catat</button>
            </form>
          )}

          {alerts.length > 0 && (
            <div className="mt-4 border-t border-slate-100 pt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Alert</p>
              <ul className="mt-2 space-y-1.5">
                {alerts.map((alert) => (
                  <li key={alert.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                    <span>
                      <b>{alert.metricKey}</b> mencapai {alert.thresholdPercent}% · {fmtDateTime(alert.triggeredAt)}
                      <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-semibold ${ALERT_BADGE[alert.status] ?? "bg-slate-100"}`}>
                        {alert.status}
                      </span>
                    </span>
                    {alert.status === "OPEN" && canUpdate && (
                      <form action={acknowledgeUsageAlert}>
                        <input type="hidden" name="id" value={alert.id} />
                        <button className="text-teal-700 hover:underline">Tangani</button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">Katalog Plan</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {plans.map((plan) => {
            const limits = parseLimits(plan.limits);
            const features = parseLimits(plan.features);
            const isCurrent = subscription?.planId === plan.id;
            return (
              <div key={plan.id} className={`rounded-xl border p-4 ${isCurrent ? "border-teal-300 bg-teal-50/50" : "border-slate-200"}`}>
                <p className="flex items-center justify-between font-semibold">
                  {plan.name}
                  {isCurrent && <span className="rounded bg-teal-600 px-1.5 py-0.5 text-[10px] text-white">AKTIF</span>}
                </p>
                <p className="text-xs uppercase text-slate-400">{plan.tier} · {plan.billingCycle}</p>
                <ul className="mt-2 space-y-0.5 text-xs text-slate-600">
                  {Object.entries(limits).map(([key, value]) => (
                    <li key={key}>{key}: <b>{fmtNumber(value)}</b></li>
                  ))}
                </ul>
                {Object.keys(features).length > 0 && (
                  <p className="mt-2 text-[11px] text-slate-400">Fitur: {Object.keys(features).join(", ")}</p>
                )}
                {canUpdate && !isCurrent && (
                  <form action={changeSubscriptionPlan} className="mt-3 flex flex-wrap gap-1.5">
                    <input type="hidden" name="planId" value={plan.id} />
                    <select name="mode" className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs">
                      <option value="now">Berlaku sekarang</option>
                      <option value="period_end">Akhir periode</option>
                    </select>
                    <button className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs text-white">Pilih plan</button>
                  </form>
                )}
              </div>
            );
          })}
          {plans.length === 0 && <p className="text-sm text-slate-500">Belum ada plan. Jalankan <code>npm run db:seed</code>.</p>}
        </div>
      </section>

      <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 bg-slate-50/70 px-5 py-3">
          <h2 className="font-semibold">Riwayat Pemakaian (50 terakhir)</h2>
        </div>
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr><th className="p-3">Periode</th><th className="p-3">Metric</th><th className="p-3">Terpakai</th><th className="p-3">Limit</th><th className="p-3">Sumber</th><th className="p-3">Dicatat</th></tr>
          </thead>
          <tbody>
            {metrics.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={6}>Belum ada pemakaian tercatat.</td></tr>}
            {metrics.map((metric) => (
              <tr key={metric.id} className="border-t border-slate-100">
                <td className="whitespace-nowrap p-3 text-xs text-slate-600">{fmtDate(metric.periodStart)} – {fmtDate(metric.periodEnd)}</td>
                <td className="p-3 font-mono text-xs">{metric.metricKey}</td>
                <td className="p-3 text-xs font-medium">{fmtNumber(metric.usedValue)}</td>
                <td className="p-3 text-xs">{metric.limitValue === null ? "-" : fmtNumber(metric.limitValue)}</td>
                <td className="p-3 text-xs text-slate-500">{metric.source}</td>
                <td className="whitespace-nowrap p-3 text-xs text-slate-500">{fmtDateTime(metric.recordedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
