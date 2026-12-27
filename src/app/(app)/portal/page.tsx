import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireAccessContext } from "@/lib/guards";
import { hasPermission } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import { ensureCurrentMonthlyInvoices, refreshOverdueInvoices } from "@/lib/monthlyBilling";
import { PayInvoiceModal } from "./PayInvoiceModal";
import { CancelPaymentButton } from "./CancelPaymentButton";

export const instant = false;

const PAY_METHOD_LABELS: Record<string, string> = {
  bank_transfer: "Transfer Bank",
  qris_static: "QRIS / E-Wallet",
  ewallet: "E-Wallet",
  cash: "Tunai",
  other: "Lainnya",
};

function money(value: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
}

function fmtDate(value: Date | null | undefined) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" }).format(value);
}

function isOpenInvoice(status: string) {
  return ["issued", "partial", "overdue"].includes(status);
}

function invoiceBadge(status: string) {
  if (status === "paid") return { label: "Lunas", cls: "bg-emerald-100 text-emerald-800" };
  if (status === "partial") return { label: "Dibayar Sebagian", cls: "bg-amber-100 text-amber-800" };
  if (status === "overdue") return { label: "Jatuh Tempo", cls: "bg-red-100 text-red-700" };
  if (status === "issued") return { label: "Belum Dibayar", cls: "bg-sky-100 text-sky-800" };
  return { label: status, cls: "bg-slate-100 text-slate-600" };
}

export default async function ParentPortalPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const context = await requireAccessContext();
  if (!context.guardianId && !context.studentId) redirect("/dashboard");
  if (!hasPermission(context, PERMISSIONS.TENANT_INVOICE_READ)) redirect("/dashboard");

  const { view } = await searchParams;
  const showAll = view === "all";

  // Auto-generate tagihan bulanan berjalan (idempotent) lalu sinkronkan status overdue.
  await ensureCurrentMonthlyInvoices(context.tenantId);
  await refreshOverdueInvoices(context.tenantId).catch(() => undefined);

  const [tenant, links, ownStudent] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: context.tenantId },
      select: { name: true, billingBankInfo: true, autoBillingEnabled: true, billingDueDay: true },
    }),
    context.guardianId
      ? prisma.studentGuardian.findMany({
          where: { tenantId: context.tenantId, guardianId: context.guardianId, status: "ACTIVE" },
          include: { student: { include: { branch: true } } },
          orderBy: { createdAt: "asc" },
        })
      : Promise.resolve([]),
    context.studentId
      ? prisma.student.findFirst({
          where: { id: context.studentId, tenantId: context.tenantId },
          include: { branch: true },
        })
      : Promise.resolve(null),
  ]);

  const children = context.guardianId
    ? links.map((l) => ({ student: l.student, canPay: l.canPay }))
    : ownStudent
      ? [{ student: ownStudent, canPay: true }]
      : [];

  const studentIds = children.map((c) => c.student.id);
  const bankInfo = tenant?.billingBankInfo || "";

  if (studentIds.length === 0) {
    return (
      <div>
        <h1 className="text-2xl font-bold">Portal Orang Tua</h1>
        <p className="mt-4 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Belum ada siswa yang terhubung dengan akun Anda. Silakan hubungi admin bimbel untuk menautkan relasi orang tua–siswa.
        </p>
      </div>
    );
  }

  const [allInvoices, allPayments, plans] = await Promise.all([
    prisma.invoice.findMany({
      where: { tenantId: context.tenantId, studentId: { in: studentIds }, status: { notIn: ["draft", "void"] } },
      include: { items: true, payments: true },
      orderBy: [{ issueDate: "desc" }, { createdAt: "desc" }],
    }),
    prisma.payment.findMany({
      where: { tenantId: context.tenantId, studentId: { in: studentIds } },
      include: { invoice: { select: { number: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.monthlyBillingPlan.findMany({
      where: { tenantId: context.tenantId, studentId: { in: studentIds } },
      include: { package: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const openInvoices = allInvoices.filter((i) => isOpenInvoice(i.status));
  const outstandingTotal = openInvoices.reduce((s, i) => s + i.balanceAmount, 0);
  const overdueTotal = allInvoices.filter((i) => i.status === "overdue").reduce((s, i) => s + i.balanceAmount, 0);
  const pendingPayments = allPayments.filter((p) => p.status === "pending");
  const pendingTotal = pendingPayments.reduce((s, p) => s + p.amount, 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Portal Orang Tua</h1>
        <p className="mt-1 text-sm text-slate-500">
          Tagihan bulanan, pembayaran, dan riwayat verifikasi untuk anak Anda di {tenant?.name || "Bimbel"}.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Tagihan Belum Lunas</p>
          <p className="mt-2 text-xl font-bold text-slate-900">{money(outstandingTotal)}</p>
          <p className="text-xs text-slate-400">{openInvoices.length} invoice terbuka</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Melebihi Jatuh Tempo</p>
          <p className={`mt-2 text-xl font-bold ${overdueTotal > 0 ? "text-red-600" : "text-slate-900"}`}>{money(overdueTotal)}</p>
          <p className="text-xs text-slate-400">segera selesaikan pembayaran</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Menunggu Verifikasi</p>
          <p className={`mt-2 text-xl font-bold ${pendingTotal > 0 ? "text-amber-600" : "text-slate-900"}`}>{money(pendingTotal)}</p>
          <p className="text-xs text-slate-400">{pendingPayments.length} pembayaran diajukan</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Invoice Lunas</p>
          <p className="mt-2 text-xl font-bold text-emerald-600">{allInvoices.filter((i) => i.status === "paid").length}</p>
          <p className="text-xs text-slate-400">telah terverifikasi lunas</p>
        </div>
      </div>

      <section className="rounded-xl border border-teal-200 bg-teal-50/60 p-5">
        <h2 className="font-semibold text-slate-900">Informasi Pembayaran</h2>
        {bankInfo ? (
          <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{bankInfo}</p>
        ) : (
          <p className="mt-2 text-sm text-slate-500">
            Nomor rekening tujuan pembayaran belum diisi admin. Silakan hubungi admin keuangan bimbel.
          </p>
        )}
        <p className="mt-2 text-xs text-slate-500">
          Klik <b>Bayar</b> pada invoice, transfer sesuai nominal, lalu isi nomor referensi. Setelah admin memverifikasi di menu Pembayaran, status invoice ini otomatis ter-update.
        </p>
      </section>

      {children.map(({ student, canPay }) => {
        const childInvoices = allInvoices.filter((i) => i.studentId === student.id && (showAll || isOpenInvoice(i.status)));
        const childPayments = allPayments.filter((p) => p.studentId === student.id);
        const activePlans = plans.filter((p) => p.studentId === student.id && p.status === "active");

        return (
          <section key={student.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 p-5">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-700 text-base font-bold text-white">
                  {student.name.charAt(0)}
                </div>
                <div>
                  <h2 className="font-bold text-slate-900">{student.name}</h2>
                  <p className="text-xs text-slate-500">
                    {[student.code, student.level, student.school, student.branch?.name].filter(Boolean).join(" • ") || "Siswa aktif"}
                  </p>
                </div>
              </div>
              {canPay ? (
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">Izin pembayaran aktif</span>
              ) : (
                <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700">Hanya lihat (izin bayar nonaktif)</span>
              )}
            </div>

            <div className="space-y-6 p-5">
              {activePlans.length > 0 && (
                <div className="rounded-lg bg-slate-50 px-4 py-3 text-xs text-slate-600">
                  <span className="font-semibold text-slate-700">Tagihan bulanan otomatis: </span>
                  {activePlans.map((p, idx) => (
                    <span key={p.id}>
                      {idx > 0 ? " • " : ""}
                      {p.title} {money(Math.max(0, p.amount - p.discountAmount))}/bln (jt. tgl {p.dueDay})
                    </span>
                  ))}
                </div>
              )}

              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-slate-800">Daftar Invoice</h3>
                  <div className="flex gap-1 rounded-lg border border-slate-200 p-0.5 text-xs">
                    <Link href="/portal" className={`rounded-md px-2.5 py-1 font-medium ${!showAll ? "bg-teal-50 text-teal-700" : "text-slate-500"}`}>
                      Belum Lunas
                    </Link>
                    <Link href="/portal?view=all" className={`rounded-md px-2.5 py-1 font-medium ${showAll ? "bg-teal-50 text-teal-700" : "text-slate-500"}`}>
                      Semua
                    </Link>
                  </div>
                </div>

                {childInvoices.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-sm text-slate-400">
                    {showAll ? "Belum ada invoice untuk anak ini." : "Tidak ada tagihan yang belum lunas. Semua tagihan sudah lunas!"}
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-100">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-500">
                        <tr>
                          <th className="p-3 font-medium">Invoice</th>
                          <th className="p-3 font-medium">Jatuh Tempo</th>
                          <th className="p-3 font-medium">Total</th>
                          <th className="p-3 font-medium">Sisa Tagihan</th>
                          <th className="p-3 font-medium">Status</th>
                          <th className="p-3 text-right font-medium">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {childInvoices.map((inv) => {
                          const pendingOnInv = inv.payments
                            .filter((p) => p.status === "pending")
                            .reduce((s, p) => s + p.amount, 0);
                          const available = Math.max(0, inv.balanceAmount - pendingOnInv);
                          const badge = invoiceBadge(inv.status);
                          return (
                            <tr key={inv.id} className="hover:bg-slate-50/60">
                              <td className="p-3 align-top">
                                <p className="font-mono text-xs font-semibold text-slate-800">{inv.number}</p>
                                {inv.billingPeriod && (
                                  <span className="mt-1 inline-block rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-medium text-teal-700">
                                    Tagihan Bulanan {inv.billingPeriod}
                                  </span>
                                )}
                                <p className="mt-1 text-xs text-slate-500">
                                  {inv.items.length > 0 ? inv.items.map((it) => it.description).join(", ") : inv.notes || "-"}
                                </p>
                              </td>
                              <td className="p-3 align-top text-xs text-slate-600">{fmtDate(inv.dueDate)}</td>
                              <td className="p-3 align-top text-xs text-slate-700">
                                {money(inv.totalAmount)}
                                {inv.discountAmount > 0 && <p className="text-[11px] text-emerald-600">Hemat {money(inv.discountAmount)}</p>}
                              </td>
                              <td className="p-3 align-top">
                                <p className="font-semibold text-slate-900">{money(inv.balanceAmount)}</p>
                                {pendingOnInv > 0 && (
                                  <p className="mt-0.5 text-[11px] text-amber-600">Termasuk {money(pendingOnInv)} menunggu verifikasi</p>
                                )}
                              </td>
                              <td className="p-3 align-top">
                                <span className={`rounded-full px-2 py-1 text-xs font-medium ${badge.cls}`}>{badge.label}</span>
                              </td>
                              <td className="p-3 text-right align-top">
                                {canPay && available > 0 ? (
                                  <PayInvoiceModal
                                    invoiceId={inv.id}
                                    invoiceNumber={inv.number}
                                    balanceAmount={inv.balanceAmount}
                                    availableAmount={available}
                                    bankInfo={bankInfo}
                                  />
                                ) : (
                                  <span className="text-xs text-slate-300">-</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div>
                <h3 className="mb-3 font-semibold text-slate-800">Riwayat Pembayaran</h3>
                {childPayments.length === 0 ? (
                  <p className="text-sm text-slate-400">Belum ada pembayaran yang diajukan.</p>
                ) : (
                  <div className="space-y-2">
                    {childPayments.slice(0, 20).map((p) => (
                      <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 px-4 py-3 text-sm">
                        <div>
                          <p className="text-xs font-semibold text-slate-800">
                            {p.invoice.number} <span className="font-normal text-slate-500">• {fmtDate(p.paidAt)}</span>
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {PAY_METHOD_LABELS[p.method] || p.method}
                            {p.referenceNo ? ` • Ref: ${p.referenceNo}` : ""}
                            {p.proofNote ? ` • ${p.proofNote}` : ""}
                          </p>
                          {p.status === "rejected" && p.rejectedReason && (
                            <p className="mt-1 text-xs text-red-600">Alasan ditolak: {p.rejectedReason}</p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="font-semibold text-slate-900">{money(p.amount)}</span>
                          {p.status === "pending" && (
                            <>
                              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800">Menunggu Verifikasi</span>
                              {canPay && <CancelPaymentButton paymentId={p.id} />}
                            </>
                          )}
                          {p.status === "verified" && <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-800">Terverifikasi</span>}
                          {p.status === "rejected" && <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-medium text-red-700">Ditolak</span>}
                          {p.status === "cancelled" && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-500">Dibatalkan</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
