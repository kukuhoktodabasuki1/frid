"use client";

import { useActionState, useState } from "react";
import { submitParentPayment } from "@/app/actions/billing";

type FormState = { ok?: boolean; message?: string; error?: string };
const initialState: FormState = {};

function money(value: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
}

function localToday() {
  const d = new Date();
  const tzOffset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tzOffset).toISOString().slice(0, 10);
}

function newIdempotencyKey() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function PayInvoiceModal({
  invoiceId,
  invoiceNumber,
  balanceAmount,
  availableAmount,
  bankInfo,
}: {
  invoiceId: string;
  invoiceNumber: string;
  balanceAmount: number;
  availableAmount: number;
  bankInfo: string;
}) {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setSession((s) => s + 1);
          setOpen(true);
        }}
        className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
      >
        Bayar
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onMouseDown={() => setOpen(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <PayFormInner
              key={session}
              invoiceId={invoiceId}
              invoiceNumber={invoiceNumber}
              balanceAmount={balanceAmount}
              availableAmount={availableAmount}
              bankInfo={bankInfo}
              onClose={() => setOpen(false)}
            />
          </div>
        </div>
      )}
    </>
  );
}

function PayFormInner({
  invoiceId,
  invoiceNumber,
  balanceAmount,
  availableAmount,
  bankInfo,
  onClose,
}: {
  invoiceId: string;
  invoiceNumber: string;
  balanceAmount: number;
  availableAmount: number;
  bankInfo: string;
  onClose: () => void;
}) {
  const [state, formAction, pending] = useActionState(submitParentPayment, initialState);
  const [method, setMethod] = useState("bank_transfer");
  const [amount, setAmount] = useState(String(Math.round(availableAmount)));
  const [idempotencyKey] = useState(newIdempotencyKey);

  if (state.ok) {
    return (
      <div className="space-y-4 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-2xl text-emerald-700">✓</div>
        <h3 className="text-lg font-bold text-slate-900">Pembayaran Terkirim</h3>
        <p className="text-sm text-slate-600">{state.message}</p>
        <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
          Status tagihan akan berubah menjadi <b>Lunas</b> atau <b>Dibayar Sebagian</b> setelah admin keuangan memverifikasi dana masuk.
        </p>
        <button type="button" onClick={onClose} className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white">
          Selesai
        </button>
      </div>
    );
  }

  const inputClass = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

  return (
    <div>
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-lg font-bold text-slate-900">Pembayaran Invoice</h3>
          <p className="font-mono text-xs text-slate-500">{invoiceNumber}</p>
        </div>
        <button type="button" onClick={onClose} className="rounded-lg px-2 py-1 text-sm text-slate-400 hover:bg-slate-100 hover:text-slate-700">
          ✕
        </button>
      </div>

      <form action={formAction} className="mt-4 space-y-4">
        <input type="hidden" name="invoiceId" value={invoiceId} />
        <input type="hidden" name="idempotencyKey" value={idempotencyKey} />

        <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-xs">
          <div>
            <p className="text-slate-500">Sisa tagihan</p>
            <p className="mt-0.5 font-semibold text-slate-900">{money(balanceAmount)}</p>
          </div>
          <div>
            <p className="text-slate-500">Masih bisa diajukan</p>
            <p className="mt-0.5 font-semibold text-teal-700">{money(availableAmount)}</p>
          </div>
        </div>

        {method !== "cash" && bankInfo && (
          <div className="rounded-xl border border-teal-100 bg-teal-50/70 p-3 text-xs text-slate-700">
            <p className="mb-1 font-semibold text-teal-900">Tujuan Pembayaran</p>
            <p className="whitespace-pre-line">{bankInfo}</p>
          </div>
        )}

        <label className="block text-sm font-medium text-slate-700">
          Nominal Pembayaran (Rp)
          <input
            name="amount"
            type="number"
            min="1"
            max={Math.round(availableAmount)}
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={inputClass}
          />
          <span className="mt-1 block text-xs font-normal text-slate-400">Bisa diubah untuk pembayaran sebagian / cicilan.</span>
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">
            Metode Pembayaran
            <select name="method" value={method} onChange={(e) => setMethod(e.target.value)} className={inputClass}>
              <option value="bank_transfer">Transfer Bank</option>
              <option value="qris_static">QRIS / E-Wallet</option>
              <option value="cash">Tunai ke Admin</option>
            </select>
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Tanggal Pembayaran
            <input name="paidAt" type="date" defaultValue={localToday()} required className={inputClass} />
          </label>
        </div>

        {method !== "cash" ? (
          <label className="block text-sm font-medium text-slate-700">
            Nomor Referensi / Berita Transfer *
            <input
              name="referenceNo"
              type="text"
              required
              placeholder="Contoh: nomor transaksi dari aplikasi bank"
              maxLength={120}
              className={inputClass}
            />
          </label>
        ) : (
          <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
            Pembayaran tunai akan berstatus <b>Menunggu Verifikasi</b> sampai admin menerima uang Anda.
          </div>
        )}

        <label className="block text-sm font-medium text-slate-700">
          Catatan Bukti (opsional)
          <input
            name="proofNote"
            type="text"
            maxLength={500}
            placeholder="Mis. nama pengirim rekening / catatan bukti transfer"
            className={inputClass}
          />
        </label>

        {state.error && (
          <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
            Batal
          </button>
          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {pending ? "Mengirim..." : `Kirim Pembayaran`}
          </button>
        </div>
      </form>
    </div>
  );
}
