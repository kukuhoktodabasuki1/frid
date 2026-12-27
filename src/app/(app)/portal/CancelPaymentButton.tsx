"use client";

import { useActionState } from "react";
import { cancelParentPayment } from "@/app/actions/billing";

const initialState: { ok?: boolean; message?: string; error?: string } = {};

export function CancelPaymentButton({ paymentId }: { paymentId: string }) {
  const [state, formAction, pending] = useActionState(cancelParentPayment, initialState);

  return (
    <div>
      <form
        action={formAction}
        onSubmit={(e) => {
          if (!window.confirm("Batalkan pengajuan pembayaran yang masih menunggu verifikasi ini?")) {
            e.preventDefault();
          }
        }}
      >
        <input type="hidden" name="paymentId" value={paymentId} />
        <button
          type="submit"
          disabled={pending}
          className="text-xs font-medium text-red-600 hover:underline disabled:opacity-50"
        >
          {pending ? "Membatalkan..." : "Batalkan"}
        </button>
      </form>
      {state.error && <p className="mt-1 text-xs text-red-600">{state.error}</p>}
    </div>
  );
}
