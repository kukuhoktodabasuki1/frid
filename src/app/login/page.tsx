import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { loginAction, logoutAction } from "@/app/actions/auth";

export const instant = false;

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await getSession();
  const { error } = await searchParams;
  if (session && error !== "forbidden") redirect("/dashboard");

  return (
    <main className="sensor-grid flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white/95 p-6 shadow-sm backdrop-blur-sm">
        <div className="mb-4 flex items-center justify-between">
          <span className="sensor-indicator"><span className="sensor-dot" /> Sensor Grid Aktif</span>
          <span className="font-mono text-[10px] text-slate-400">BIMBEL TAB</span>
        </div>
        <h1 className="text-xl font-bold">Masuk Bimbel Tab</h1>
        <p className="mt-1 text-sm text-slate-500">Gunakan akun owner yang sudah di-seed.</p>
        {error === "invalid" && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">Email atau kata sandi salah.</p>}
        {error === "forbidden" && (
          <div className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            <p>Akun ini tidak memiliki akses ke halaman tersebut. Keluar lalu masuk dengan akun yang tepat.</p>
            <form action={logoutAction} className="mt-2">
              <button className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs">Keluar</button>
            </form>
          </div>
        )}
        <form action={loginAction} className="mt-6 space-y-4">
          <label className="block text-sm">
            Email
            <input name="email" type="email" required defaultValue="owner@bimbel.test" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="block text-sm">
            Kata sandi
            <input name="password" type="password" required defaultValue="admin123" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <button className="w-full rounded-lg bg-slate-900 px-4 py-2 text-white">Masuk</button>
        </form>
        <p className="mt-4 text-xs text-slate-500">Demo: owner@bimbel.test / admin123</p>
        <p className="mt-1 text-xs text-slate-500">Akun role lain: manager@, admin@, academic@, tutor@, finance@, student@, parent@bimbel.test</p>
        <Link href="/" className="mt-3 block text-center text-xs text-slate-500">Kembali</Link>
        <Link href="/kiosk" className="mt-1 block text-center text-xs font-medium text-teal-700 hover:underline">
          Mode kiosk scan kartu →
        </Link>
      </div>
    </main>
  );
}
