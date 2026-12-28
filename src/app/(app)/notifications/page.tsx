import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { isBranchWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";
import { whatsAppConfigured } from "@/lib/whatsapp";
import { resendWhatsApp, sendGuardianWhatsApp, sendInvoiceReminder } from "@/app/actions/notifications";

export const instant = false;

const STATUS_BADGE: Record<string, string> = {
  SENT: "bg-emerald-100 text-emerald-700",
  FAILED: "bg-red-100 text-red-700",
  SKIPPED: "bg-amber-100 text-amber-700",
  PENDING: "bg-slate-100 text-slate-600",
};

function fmt(value: Date) {
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(value);
}

function money(value: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
}

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const context = await requirePermission(PERMISSIONS.TENANT_SETTINGS_READ);
  if (!isBranchWide(context)) redirect("/dashboard?error=forbidden");
  const { ok, error } = await searchParams;

  const [guardians, invoices, messages] = await Promise.all([
    prisma.guardian.findMany({
      where: { tenantId: context.tenantId, OR: [{ phone: { not: null } }, { whatsapp: { not: null } }] },
      orderBy: { name: "asc" },
    }),
    prisma.invoice.findMany({
      where: { tenantId: context.tenantId, status: { notIn: ["paid", "void"] } },
      include: { student: true },
      orderBy: { issueDate: "desc" },
      take: 50,
    }),
    prisma.whatsAppMessage.findMany({
      where: { tenantId: context.tenantId },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ]);

  const configured = whatsAppConfigured();
  const canSend = context.permissions.includes(PERMISSIONS.TENANT_SETTINGS_UPDATE);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">Komunikasi</p>
        <h1 className="mt-1 text-2xl font-bold">Notifikasi WhatsApp</h1>
        <p className="mt-1 text-sm text-slate-500">
          Kirim WhatsApp ke wali/orang tua lewat WhatsApp Cloud API (Meta).
        </p>
      </div>

      {ok && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{ok}</p>}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Status Integrasi</h2>
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${configured ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
            {configured ? "Siap mengirim" : "Belum dikonfigurasi"}
          </span>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Env yang dibutuhkan: <code className="rounded bg-slate-100 px-1">WHATSAPP_TOKEN</code>,{" "}
          <code className="rounded bg-slate-100 px-1">WHATSAPP_PHONE_NUMBER_ID</code>; opsional{" "}
          <code className="rounded bg-slate-100 px-1">WHATSAPP_API_VERSION</code>,{" "}
          <code className="rounded bg-slate-100 px-1">WHATSAPP_TEMPLATE_NAME</code> (wajib untuk pesan di luar jendela 24 jam),{" "}
          <code className="rounded bg-slate-100 px-1">WHATSAPP_TEMPLATE_LANGUAGE</code>.
        </p>
        {!configured && (
          <p className="mt-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
            Tanpa token, pesan tetap dicatat di outbox dengan status SKIPPED dan bisa dikirim ulang setelah token diisi.
          </p>
        )}
      </section>

      {canSend && (
        <div className="grid gap-6 lg:grid-cols-2">
          <form action={sendGuardianWhatsApp} className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold">Kirim pesan ke wali</h2>
            <select name="guardianId" required className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">Pilih wali</option>
              {guardians.map((guardian) => (
                <option key={guardian.id} value={guardian.id}>
                  {guardian.name} · {guardian.whatsapp || guardian.phone}
                </option>
              ))}
            </select>
            <textarea name="body" rows={3} required placeholder="Isi pesan WhatsApp…" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <button className="mt-2 rounded-lg bg-teal-700 px-4 py-2 text-sm text-white">Kirim WhatsApp</button>
            {guardians.length === 0 && <p className="mt-2 text-xs text-slate-500">Belum ada wali dengan nomor telepon.</p>}
          </form>

          <form action={sendInvoiceReminder} className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold">Pengingat tagihan ke wali</h2>
            <select name="invoiceId" required className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">Pilih invoice belum lunas</option>
              {invoices.map((invoice) => (
                <option key={invoice.id} value={invoice.id}>
                  {invoice.number} · {invoice.student.name} · {money(invoice.balanceAmount > 0 ? invoice.balanceAmount : invoice.totalAmount)}
                </option>
              ))}
            </select>
            <p className="mt-2 text-xs text-slate-500">
              Pesan dikirim ke semua wali aktif siswa yang punya nomor WhatsApp valid.
            </p>
            <button className="mt-2 rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Kirim pengingat</button>
            {invoices.length === 0 && <p className="mt-2 text-xs text-slate-500">Tidak ada invoice belum lunas.</p>}
          </form>
        </div>
      )}

      <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 bg-slate-50/70 px-5 py-3">
          <h2 className="font-semibold">Outbox (30 terakhir)</h2>
        </div>
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr><th className="p-3">Waktu</th><th className="p-3">Ke</th><th className="p-3">Pesan</th><th className="p-3">Status</th><th className="p-3">Aksi</th></tr>
          </thead>
          <tbody>
            {messages.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={5}>Belum ada pesan.</td></tr>}
            {messages.map((message) => (
              <tr key={message.id} className="border-t border-slate-100 align-top">
                <td className="whitespace-nowrap p-3 text-xs text-slate-600">{fmt(message.createdAt)}</td>
                <td className="p-3 font-mono text-xs">{message.to}</td>
                <td className="max-w-md p-3 text-xs text-slate-600">
                  <div className="line-clamp-2">{message.body}</div>
                  {message.error && <div className="mt-1 text-red-600">{message.error}</div>}
                  {message.providerMessageId && <div className="mt-1 font-mono text-[10px] text-slate-400">id: {message.providerMessageId}</div>}
                </td>
                <td className="p-3">
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_BADGE[message.status] ?? "bg-slate-100 text-slate-600"}`}>
                    {message.status}
                  </span>
                  <div className="mt-1 text-[10px] text-slate-400">percobaan: {message.attempts}</div>
                </td>
                <td className="p-3">
                  {canSend && message.status !== "SENT" && (
                    <form action={resendWhatsApp}>
                      <input type="hidden" name="id" value={message.id} />
                      <button className="text-xs text-teal-700 underline">Kirim ulang</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
