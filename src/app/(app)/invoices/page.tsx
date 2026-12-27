import Link from "next/link";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isTenantWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import { ensureCurrentMonthlyInvoices, refreshOverdueInvoices } from "@/lib/monthlyBilling";

export const instant = false;

function money(value: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
}

function fmtDate(value: Date | null) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" }).format(value);
}

const STATUS_MAP: Record<string, { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-slate-100 text-slate-600" },
  issued: { label: "Belum Dibayar", cls: "bg-sky-100 text-sky-800" },
  partial: { label: "Dibayar Sebagian", cls: "bg-amber-100 text-amber-800" },
  paid: { label: "Lunas", cls: "bg-emerald-100 text-emerald-800" },
  overdue: { label: "Jatuh Tempo", cls: "bg-red-100 text-red-700" },
  void: { label: "Void", cls: "bg-slate-200 text-slate-500" },
};

export default async function InvoicesPage() {
  const context = await requirePermission(PERMISSIONS.TENANT_INVOICE_READ);
  await ensureCurrentMonthlyInvoices(context.tenantId);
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
  const invoices = await prisma.invoice.findMany({
    where: { tenantId: context.tenantId, student: studentFilter as object },
    include: { student: true, items: true, payments: true },
    orderBy: [{ issueDate: "desc" }, { createdAt: "desc" }],
  });

  const isStaff = !context.guardianId && !context.studentId;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Invoice</h1>
          <p className="mt-1 text-sm text-slate-500">Tagihan otomatis saat paket di-assign maupun tagihan bulanan berkala.</p>
        </div>
        {isStaff ? (
          <div className="flex gap-2">
            <Link href="/billing-monthly" className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800">
              Tagihan Bulanan Otomatis
            </Link>
            <Link href="/payments" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50">
              Pembayaran
            </Link>
          </div>
        ) : (
          <Link href="/portal" className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800">
            Bayar di Portal Orang Tua →
          </Link>
        )}
      </div>

      <section className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="p-3">No</th>
              <th className="p-3">Siswa</th>
              <th className="p-3">Jatuh Tempo</th>
              <th className="p-3">Total</th>
              <th className="p-3">Dibayar</th>
              <th className="p-3">Sisa</th>
              <th className="p-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {invoices.map((invoice) => {
              const st = STATUS_MAP[invoice.status] || STATUS_MAP.issued;
              return (
                <tr key={invoice.id} className="border-t border-slate-100">
                  <td className="p-3">
                    <p className="font-medium">{invoice.number}</p>
                    {invoice.billingPeriod ? (
                      <span className="mt-1 inline-block rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-medium text-teal-700">
                        Bulanan {invoice.billingPeriod}
                      </span>
                    ) : (
                      <p className="text-[11px] text-slate-400">Paket / manual</p>
                    )}
                    {invoice.items.length > 0 && <p className="mt-0.5 text-xs text-slate-400">{invoice.items.map((i) => i.description).join(", ")}</p>}
                  </td>
                  <td className="p-3">{invoice.student.name}</td>
                  <td className="p-3 text-xs text-slate-600">{fmtDate(invoice.dueDate)}</td>
                  <td className="p-3">{money(invoice.totalAmount)}</td>
                  <td className="p-3">{money(invoice.paidAmount)}</td>
                  <td className="p-3 font-medium">{money(invoice.balanceAmount)}</td>
                  <td className="p-3"><span className={`rounded-full px-2 py-1 text-xs font-medium ${st.cls}`}>{st.label}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
