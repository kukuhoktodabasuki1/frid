import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { hasPermission, isTenantWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import {
  createMonthlyPlan,
  generateMonthlyInvoicesAction,
  updateBillingSettings,
  updateMonthlyPlanStatus,
} from "@/app/actions/billing";
import { currentPeriodJakarta, ensureCurrentMonthlyInvoices, refreshOverdueInvoices } from "@/lib/monthlyBilling";

export const instant = false;

function money(value: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
}

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  active: { label: "Aktif", cls: "bg-emerald-100 text-emerald-800" },
  paused: { label: "Dijeda", cls: "bg-amber-100 text-amber-800" },
  stopped: { label: "Dihentikan", cls: "bg-slate-200 text-slate-600" },
};

export default async function BillingMonthlyPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const context = await requirePermission(PERMISSIONS.TENANT_INVOICE_READ);
  if (context.guardianId || context.studentId) redirect("/portal");
  const { ok, error } = await searchParams;

  await ensureCurrentMonthlyInvoices(context.tenantId);
  await refreshOverdueInvoices(context.tenantId).catch(() => undefined);

  const canManage = hasPermission(context, PERMISSIONS.TENANT_INVOICE_CREATE);
  const canSettings =
    hasPermission(context, PERMISSIONS.TENANT_SETTINGS_UPDATE) ||
    hasPermission(context, PERMISSIONS.TENANT_INVOICE_UPDATE);
  const canReadPayments = hasPermission(context, PERMISSIONS.TENANT_PAYMENT_READ);

  const branchScope = isTenantWide(context)
    ? {}
    : { branchId: { in: context.branchIds.length ? context.branchIds : ["__none__"] } };

  const [tenant, students, plans, packages] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: context.tenantId },
      select: { name: true, autoBillingEnabled: true, billingDueDay: true, billingBankInfo: true },
    }),
    prisma.student.findMany({
      where: { tenantId: context.tenantId, status: "active", ...branchScope },
      orderBy: { name: "asc" },
    }),
    prisma.monthlyBillingPlan.findMany({
      where: {
        tenantId: context.tenantId,
        student: branchScope.branchId ? { branchId: branchScope.branchId } : undefined,
      },
      include: { student: true, package: true, _count: { select: { invoices: true } } },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    }),
    prisma.package.findMany({
      where: { tenantId: context.tenantId, isActive: true },
      orderBy: { name: "asc" },
    }),
  ]);

  const currentPeriod = currentPeriodJakarta();
  const inputClass = "rounded-lg border border-slate-300 px-3 py-2 text-sm w-full";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Tagihan Bulanan Otomatis</h1>
          <p className="mt-1 text-sm text-slate-500">
            Atur tagihan rutin bulanan siswa. Invoice dibuat otomatis mulai tanggal 1 tanpa duplikasi.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/invoices" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50">
            Lihat Invoice
          </Link>
          {canReadPayments && (
            <Link href="/payments" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50">
              Verifikasi Pembayaran
            </Link>
          )}
        </div>
      </div>

      {ok && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{ok}</p>}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Generate Invoice Bulanan</h2>
          <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
            <p>
              Status auto-generate:{" "}
              <span className={`font-semibold ${tenant?.autoBillingEnabled ? "text-emerald-700" : "text-slate-500"}`}>
                {tenant?.autoBillingEnabled ? "Aktif" : "Nonaktif"}
              </span>
            </p>
            <p className="mt-1">
              Saat aktif, invoice periode bulan berjalan dibuat otomatis saat halaman dibuka mulai tanggal 1. Tombol di bawah dapat digunakan untuk generate manual (termasuk bulan depan) atau saat auto-generate nonaktif.
            </p>
          </div>
          {canManage ? (
            <form action={generateMonthlyInvoicesAction} className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-medium text-slate-600">
                Periode Bulan Tagihan
                <input name="period" type="month" defaultValue={currentPeriod} required className={`${inputClass} mt-1`} />
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Jatuh Tempo Khusus (opsional)
                <input name="dueDate" type="date" className={`${inputClass} mt-1`} />
              </label>
              <div className="sm:col-span-2">
                <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800">
                  Generate Invoice Bulanan
                </button>
                <p className="mt-2 text-xs text-slate-400">
                  Kosongkan jatuh tempo khusus untuk memakai tanggal jatuh tempo masing-masing tagihan siswa. Invoice yang sudah ada tidak akan digandakan.
                </p>
              </div>
            </form>
          ) : (
            <p className="text-xs text-slate-400">Akun Anda hanya memiliki izin lihat (read-only).</p>
          )}
        </section>

        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Pengaturan Rekening & Jadwal</h2>
          {canSettings ? (
            <form action={updateBillingSettings} className="space-y-3">
              <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-700">
                <input type="checkbox" name="autoBillingEnabled" defaultChecked={tenant?.autoBillingEnabled ?? true} className="mt-1 h-4 w-4 accent-teal-700" />
                <span>
                  <span className="font-medium">Aktifkan auto-generate invoice bulanan</span>
                  <span className="block text-xs text-slate-500">Tagihan bulan berjalan dibuat otomatis untuk semua paket tagihan bulanan berstatus Aktif.</span>
                </span>
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Tanggal Jatuh Tempo Default (1–28)
                <input name="billingDueDay" type="number" min="1" max="28" defaultValue={tenant?.billingDueDay ?? 10} className={`${inputClass} mt-1`} />
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Info Rekening / Pembayaran untuk Orang Tua
                <textarea
                  name="billingBankInfo"
                  rows={4}
                  defaultValue={tenant?.billingBankInfo || ""}
                  placeholder={"Contoh:\nBCA 1234567890 a.n. Bimbel Terpadu\nQRIS / DANA / GoPay: 0812-3456-7890"}
                  className={`${inputClass} mt-1`}
                />
                <span className="mt-1 block text-xs font-normal text-slate-400">Ditampilkan di Portal Orang Tua dan di modal pembayaran.</span>
              </label>
              <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800">
                Simpan Pengaturan Tagihan
              </button>
            </form>
          ) : (
            <div className="text-xs text-slate-500">
              <p>Akun Anda tidak memiliki izin mengubah pengaturan tagihan.</p>
              {tenant?.billingBankInfo && <p className="mt-2 whitespace-pre-line rounded-lg bg-slate-50 p-3">{tenant.billingBankInfo}</p>}
            </div>
          )}
        </section>
      </div>

      {canManage && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Tetapkan Tagihan Bulanan ke Siswa</h2>
          <form action={createMonthlyPlan} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block text-xs font-medium text-slate-600">
              Siswa *
              <select name="studentId" required className={`${inputClass} mt-1`}>
                <option value="">Pilih siswa</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}{s.code ? ` (${s.code})` : ""}</option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-600">
              Nama Tagihan *
              <input name="title" defaultValue="SPP Bulanan" required maxLength={100} className={`${inputClass} mt-1`} />
            </label>
            <label className="block text-xs font-medium text-slate-600">
              Nominal Bulanan (IDR) *
              <input name="amount" type="number" min="1" required placeholder="mis. 400000" className={`${inputClass} mt-1`} />
            </label>
            <label className="block text-xs font-medium text-slate-600">
              Diskon per Bulan (IDR)
              <input name="discountAmount" type="number" min="0" defaultValue="0" className={`${inputClass} mt-1`} />
            </label>
            <label className="block text-xs font-medium text-slate-600">
              Paket Referensi (opsional)
              <select name="packageId" className={`${inputClass} mt-1`}>
                <option value="">Tanpa paket khusus</option>
                {packages.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} - {money(p.price)}</option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-600">
              Jatuh Tempo Tiap Tanggal
              <input name="dueDay" type="number" min="1" max="28" defaultValue={tenant?.billingDueDay ?? 10} className={`${inputClass} mt-1`} />
            </label>
            <label className="block text-xs font-medium text-slate-600">
              Mulai Periode *
              <input name="startPeriod" type="month" defaultValue={currentPeriod} required className={`${inputClass} mt-1`} />
            </label>
            <label className="block text-xs font-medium text-slate-600">
              Sampai Periode (opsional)
              <input name="endPeriod" type="month" className={`${inputClass} mt-1`} />
            </label>
            <div className="sm:col-span-2 lg:col-span-4">
              <button className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800">
                Tambah & Buat Invoice Bulan Ini
              </button>
              <p className="mt-2 text-xs text-slate-400">
                Invoice untuk bulan berjalan langsung dibuat saat disimpan. Bulan berikutnya dibuat otomatis oleh sistem.
              </p>
            </div>
          </form>
        </section>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 p-5">
          <h2 className="font-semibold">Daftar Tagihan Bulanan Siswa ({plans.length})</h2>
        </div>
        {plans.length === 0 ? (
          <p className="p-6 text-center text-sm text-slate-400">Belum ada tagihan bulanan yang ditetapkan.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="p-3 font-medium">Siswa</th>
                  <th className="p-3 font-medium">Tagihan</th>
                  <th className="p-3 font-medium">Nominal</th>
                  <th className="p-3 font-medium">Periode</th>
                  <th className="p-3 font-medium">Jatuh Tempo</th>
                  <th className="p-3 font-medium">Invoice</th>
                  <th className="p-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {plans.map((plan) => {
                  const badge = STATUS_LABELS[plan.status] || STATUS_LABELS.active;
                  return (
                    <tr key={plan.id} className="hover:bg-slate-50/60">
                      <td className="p-3 font-medium text-slate-800">{plan.student.name}</td>
                      <td className="p-3">
                        <p>{plan.title}</p>
                        {plan.package && <p className="text-xs text-slate-400">{plan.package.name}</p>}
                      </td>
                      <td className="p-3">
                        <p className="font-semibold">{money(Math.max(0, plan.amount - plan.discountAmount))}</p>
                        {plan.discountAmount > 0 && <p className="text-xs text-emerald-600">Diskon {money(plan.discountAmount)}</p>}
                      </td>
                      <td className="p-3 text-xs text-slate-600">{plan.startPeriod} → {plan.endPeriod || "seterusnya"}</td>
                      <td className="p-3 text-xs text-slate-600">Tanggal {plan.dueDay}</td>
                      <td className="p-3 text-xs text-slate-600">{plan._count.invoices} terbit</td>
                      <td className="p-3">
                        {canManage ? (
                          <form action={updateMonthlyPlanStatus} className="flex items-center gap-1.5">
                            <input type="hidden" name="planId" value={plan.id} />
                            <select name="status" defaultValue={plan.status} className="rounded-lg border border-slate-300 px-2 py-1 text-xs">
                              <option value="active">Aktif</option>
                              <option value="paused">Dijeda</option>
                              <option value="stopped">Dihentikan</option>
                            </select>
                            <button className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium hover:bg-slate-200">Ubah</button>
                          </form>
                        ) : (
                          <span className={`rounded-full px-2 py-1 text-xs font-medium ${badge.cls}`}>{badge.label}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
