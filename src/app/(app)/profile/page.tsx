import { prisma } from "@/lib/db";
import { requireAccessContext } from "@/lib/guards";
import { changeOwnPassword } from "@/app/actions/access";

export const instant = false;

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const context = await requireAccessContext();
  const { ok, error } = await searchParams;
  const user = await prisma.user.findUnique({ where: { id: context.userId } });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">Akun</p>
        <h1 className="mt-1 text-2xl font-bold">Profil &amp; Password</h1>
        <p className="mt-1 text-sm text-slate-500">Informasi akun Anda dan ubah password sendiri.</p>
      </div>

      {ok && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{ok}</p>}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Informasi akun</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Nama</dt><dd className="font-medium">{user?.name ?? "-"}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Email</dt><dd className="break-all font-mono text-xs">{user?.email ?? "-"}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Role</dt><dd className="text-right text-xs">{context.roles.join(", ") || "-"}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Cabang</dt><dd className="text-right text-xs">{context.branchIds.length ? `${context.branchIds.length} cabang` : "tenant-wide"}</dd></div>
          </dl>
        </section>

        <form action={changeOwnPassword} className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Ubah password</h2>
          <div className="mt-3 space-y-2">
            <input name="currentPassword" type="password" required placeholder="Password saat ini" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input name="newPassword" type="password" required minLength={6} placeholder="Password baru (min. 6 karakter)" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input name="confirmPassword" type="password" required minLength={6} placeholder="Ulangi password baru" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <button className="mt-3 rounded-lg bg-teal-700 px-4 py-2 text-sm text-white">Simpan password</button>
        </form>
      </div>
    </div>
  );
}
