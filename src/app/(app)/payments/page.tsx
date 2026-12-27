import Link from "next/link";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isTenantWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import { recordPayment, verifyPayment } from "@/app/actions/domain";
import { refreshOverdueInvoices } from "@/lib/monthlyBilling";

export const instant = false;

function money(value: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
}

const METHOD_LABELS: Record<string, string> = {
  bank_transfer: "Transfer Bank",
  cash: "Tunai",
  qris_static: "QRIS / E-Wallet",
  ewallet: "E-Wallet",
  other: "Lainnya",
};

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  pending: { label: "Menunggu Verifikasi", cls: "bg-amber-100 text-amber-800" },
  verified: { label: "Terverifikasi", cls: "bg-emerald-100 text-emerald-800" },
  rejected: { label: "Ditolak", cls: "bg-red-100 text-red-700" },
  cancelled: { label: "Dibatalkan Pengaju", cls: "bg-slate-100 text-slate-500" },
};

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const context = await requirePermission(PERMISSIONS.TENANT_PAYMENT_READ);
  const { ok, error } = await searchParams;
  await refreshOverdueInvoices(context.tenantId).catch(() => undefined);

  let studentFilter: object = {};
  if (!isTenantWide(context)) {
    if (context.studentId) studentFilter = { id: context.studentId };
    else if (context.guardianId) {
      const links = await prisma.studentGuardian.findMany({
        where: { tenantId: context.tenantId, guardianId: context.guardianId, status: "ACTIVE", canPay: true },
        select: { studentId: true },
      });
      studentFilter = { id: { in: links.map((link) => link.studentId) } };
    } else {
      studentFilter = { branchId: { in: context.branchIds.length ? context.branchIds : ["__none__"] } };
    }
  }
  const [payments, invoices] = await Promise.all([
    prisma.payment.findMany({
      where: { tenantId: context.tenantId, student: studentFilter as object },
      include: { invoice: { include: { student: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.invoice.findMany({
      where: { tenantId: context.tenantId, student: studentFilter as object, status: { notIn: ["paid", "void"] } },
      include: { student: true },
    }),
  ]);
  const canCreate = context.permissions.includes(PERMISSIONS.TENANT_PAYMENT_CREATE);
  const canVerify = context.permissions.includes(PERMISSIONS.TENANT_PAYMENT_UPDATE);
  const pendingCount = payments.filter((p) => p.status === "pending").length;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Pembayaran</h1>
          <p className="mt-1 text-sm text-slate-500">
            Pencatatan bukti transfer dan verifikasi admin keuangan.
            {canVerify && pendingCount > 0 && (
              <span className="ml-2 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                {pendingCount} menunggu verifikasi
              </span>
            )}
          </p>
        </div>
        {(context.guardianId || context.studentId) && (
          <Link href="/portal" className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800">
            Buka Portal Orang Tua
          </Link>
        )}
      </div>

      {ok && <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{ok}</p>}
      {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {canCreate && (
        <form action={recordPayment} className="mt-6 grid gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-4">
          <select name="invoiceId" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">Pilih invoice</option>
            {invoices.map((invoice) => (
              <option key={invoice.id} value={invoice.id}>
                {invoice.number} - {invoice.student.name} (sisa {money(invoice.balanceAmount)})
              </option>
            ))}
          </select>
          <input name="amount" type="number" min="1" placeholder="Jumlah" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <select name="method" className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="bank_transfer">Transfer Bank</option>
            <option value="cash">Tunai</option>
            <option value="qris_static">QRIS / E-Wallet</option>
          </select>
          <input name="referenceNo" placeholder="Nomor referensi transfer (opsional)" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <input name="proofNote" placeholder="Catatan bukti (opsional)" className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2 lg:col-span-3" />
          <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white sm:col-span-2 lg:col-span-4">Catat pembayaran</button>
        </form>
      )}

      <section className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="p-3">Invoice</th>
              <th className="p-3">Siswa</th>
              <th className="p-3">Metode / Referensi</th>
              <th className="p-3">Jumlah</th>
              <th className="p-3">Status</th>
              {canVerify && <th className="p-3">Aksi</th>}
            </tr>
          </thead>
          <tbody>
            {payments.map((payment) => {
              const st = STATUS_LABELS[payment.status] || { label: payment.status, cls: "bg-slate-100 text-slate-600" };
              return (
                <tr key={payment.id} className={`border-t border-slate-100 ${payment.status === "pending" ? "bg-amber-50/30" : ""}`}>
                  <td className="p-3 font-medium">{payment.invoice.number}</td>
                  <td className="p-3">{payment.invoice.student.name}</td>
                  <td className="p-3 text-xs">
                    <p>{METHOD_LABELS[payment.method] || payment.method}</p>
                    {payment.referenceNo && <p className="font-mono text-slate-600">Ref: {payment.referenceNo}</p>}
                    {payment.proofNote && <p className="text-slate-500">{payment.proofNote}</p>}
                  </td>
                  <td className="p-3 font-medium">{money(payment.amount)}</td>
                  <td className="p-3">
                    <span className={`rounded-full px-2 py-1 text-xs font-medium ${st.cls}`}>{st.label}</span>
                    {payment.status === "rejected" && payment.rejectedReason && (
                      <p className="mt-1 text-xs text-red-600">{payment.rejectedReason}</p>
                    )}
                  </td>
                  {canVerify && (
                    <td className="p-3">
                      {payment.status === "pending" && (
                        <div className="flex flex-wrap gap-2">
                          <form action={verifyPayment}>
                            <input type="hidden" name="paymentId" value={payment.id} />
                            <button className="rounded bg-emerald-600 px-2 py-1 text-xs text-white hover:bg-emerald-700">Verifikasi</button>
                          </form>
                          <form action={verifyPayment} className="flex gap-1">
                            <input type="hidden" name="paymentId" value={payment.id} />
                            <input type="hidden" name="reject" value="1" />
                            <input name="reason" placeholder="Alasan" className="w-28 rounded border border-slate-300 px-2 py-1 text-xs" />
                            <button className="rounded bg-red-600 px-2 py-1 text-xs text-white hover:bg-red-700">Tolak</button>
                          </form>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
