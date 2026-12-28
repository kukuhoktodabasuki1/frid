import Link from "next/link";
import { io } from "next/cache";
import { prisma } from "@/lib/db";
import { kioskScanRfidCard } from "@/app/actions/publicAttendance";
import { ScanStation } from "@/components/ScanStation";

export const instant = false;

export default async function KioskPage({
  searchParams,
}: {
  searchParams: Promise<{ tenant?: string }>;
}) {
  await io();
  const { tenant: tenantParam } = await searchParams;
  const slug = String(tenantParam || "").trim().toLowerCase();
  const tenants = await prisma.tenant.findMany({
    where: { status: "ACTIVE" },
    orderBy: { createdAt: "asc" },
    select: { name: true, slug: true },
  });
  const tenant = slug
    ? tenants.find((item) => item.slug === slug)
    : tenants.length === 1
      ? tenants[0]
      : null;

  return (
    <main className="sensor-grid flex min-h-screen flex-col px-4 py-8">
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">Mode Kiosk</p>
            <h1 className="mt-1 text-2xl font-bold">Scan Kehadiran</h1>
            <p className="mt-1 text-sm text-slate-500">
              {tenant ? `${tenant.name} · tempelkan kartu RFID siswa` : "Pilih cabang untuk membuka kiosk scan."}
            </p>
          </div>
          <Link
            href="/login"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Login staff
          </Link>
        </div>

        <div className="mt-6 flex flex-1 flex-col">
          {tenant ? (
            <>
              <ScanStation
                action={kioskScanRfidCard}
                variant="kiosk"
                tenantSlug={tenant.slug}
                fill
              />
              <p className="mt-4 text-center text-xs text-slate-500">
                Kiosk publik hanya menampilkan nama dan status kehadiran. Data lain tersedia setelah login staff.
              </p>
            </>
          ) : (
            <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              {tenants.length === 0 ? (
                <p className="text-sm text-slate-600">Belum ada cabang aktif. Hubungi administrator.</p>
              ) : (
                <>
                  {slug && (
                    <p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                      Cabang dengan slug <span className="font-mono">{slug}</span> tidak ditemukan.
                    </p>
                  )}
                  <p className="text-sm text-slate-600">
                    Ada beberapa cabang. Masukkan slug cabang yang tertera di alamat kiosk.
                  </p>
                  <form method="get" className="mt-4 flex gap-2">
                    <input
                      name="tenant"
                      required
                      defaultValue={slug}
                      placeholder="mis. bimbel-demo"
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white hover:bg-slate-800">
                      Buka
                    </button>
                  </form>
                  <p className="mt-3 text-xs text-slate-500">
                    Slug cabang tertera di alamat kiosk yang diberikan administrator.
                  </p>
                </>
              )}
            </div>
          )}
        </div>

        <p className="mt-8 text-center text-xs text-slate-400">
          Bimbel Tab · Kiosk scan kartu RFID
        </p>
      </div>
    </main>
  );
}
