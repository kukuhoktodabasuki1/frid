import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { PERMISSIONS } from "@/lib/permissions";
import { ROLE_LABELS, TENANT_ROLE_KEYS } from "@/lib/roles";
import {
  assignUserBranch,
  assignUserRole,
  createTenantUser,
  deleteTenantUser,
  linkParentToStudent,
  setUserStatus,
  updateUserPassword,
} from "@/app/actions/access";
import { ConfirmSubmitButton } from "@/components/ConfirmSubmitButton";

export const instant = false;

export default async function AccessPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const context = await requirePermission(PERMISSIONS.TENANT_ROLE_ASSIGN);
  const { ok, error } = await searchParams;
  const [users, branches, students, guardianProfiles, roleAssignments, branchAssignments, links] =
    await Promise.all([
      prisma.user.findMany({
        where: { tenantId: context.tenantId },
        include: {
          userRoles: { include: { role: true } },
          branchAssignments: { include: { branch: true } },
          studentProfile: true,
          guardianProfile: true,
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.branch.findMany({ where: { tenantId: context.tenantId } }),
      prisma.student.findMany({ where: { tenantId: context.tenantId }, orderBy: { name: "asc" } }),
      prisma.guardianProfile.findMany({
        where: { tenantId: context.tenantId },
        include: { guardian: true, user: true },
      }),
      prisma.userRole.findMany({
        where: { role: { tenantId: context.tenantId } },
        include: { role: true, user: true },
      }),
      prisma.userBranchAssignment.findMany({
        where: { tenantId: context.tenantId },
        include: { branch: true, user: true },
      }),
      prisma.studentGuardian.findMany({
        where: { tenantId: context.tenantId },
        include: { student: true, guardian: true },
      }),
    ]);

  const roles = new Map<string, string>();
  roleAssignments.forEach((assignment) => roles.set(assignment.user.id, assignment.role.name));
  const userBranches = new Map<string, string[]>();
  branchAssignments.forEach((assignment) => {
    const list = userBranches.get(assignment.user.id) ?? [];
    list.push(assignment.branch.name);
    userBranches.set(assignment.user.id, list);
  });

  return (
    <div>
      <h1 className="text-2xl font-bold">Roles &amp; Access</h1>
      <p className="mt-1 text-sm text-slate-500">
        Kelola peran, akses cabang, dan relasi orang tua-siswa.
      </p>

      {ok && <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{ok}</p>}
      {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <form action={createTenantUser} className="mt-6 grid gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-4">
        <input name="name" placeholder="Nama" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        <input name="email" type="email" placeholder="Email" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        <input name="password" placeholder="Password awal" defaultValue="bimbel123" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        <select name="role" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
          {TENANT_ROLE_KEYS.map((role) => (
            <option key={role} value={role}>{ROLE_LABELS[role]}</option>
          ))}
        </select>
        <select name="branchId" className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
          <option value="">Tanpa cabang</option>
          {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
        </select>
        <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white sm:col-span-2 lg:col-span-3">Buat user + role</button>
      </form>

      <section className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr><th className="p-3">User</th><th className="p-3">Role</th><th className="p-3">Cabang</th><th className="p-3">Aksi</th></tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id} className="border-t border-slate-100">
                <td className="p-3">
                  <div className="font-medium">{user.name}</div>
                  <div className="text-xs text-slate-500">{user.email}</div>
                  {user.status !== "active" && <div className="text-xs font-medium text-red-600">nonaktif</div>}
                  {user.studentProfile && <div className="text-xs text-emerald-700">Student profile</div>}
                  {user.guardianProfile && <div className="text-xs text-indigo-700">Guardian profile</div>}
                </td>
                <td className="p-3">{roles.get(user.id) || "-"}</td>
                <td className="p-3">{(userBranches.get(user.id) || []).join(", ") || "tenant-wide"}</td>
                <td className="p-3">
                  <div className="flex flex-wrap gap-2">
                    <form action={assignUserRole} className="flex gap-1">
                      <input type="hidden" name="userId" value={user.id} />
                      <select name="role" className="rounded border border-slate-300 px-2 py-1 text-xs">
                        {TENANT_ROLE_KEYS.map((role) => (
                          <option key={role} value={role}>{ROLE_LABELS[role]}</option>
                        ))}
                      </select>
                      <button className="text-xs underline">Set role</button>
                    </form>
                    <form action={assignUserBranch} className="flex gap-1">
                      <input type="hidden" name="userId" value={user.id} />
                      <select name="branchId" className="rounded border border-slate-300 px-2 py-1 text-xs">
                        <option value="">Pilih cabang</option>
                        {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                      </select>
                      <button className="text-xs underline">Assign</button>
                    </form>
                    <form action={updateUserPassword} className="flex gap-1">
                      <input type="hidden" name="userId" value={user.id} />
                      <input name="password" type="password" required minLength={6} placeholder="Password baru" className="w-28 rounded border border-slate-300 px-2 py-1 text-xs" />
                      <button className="text-xs underline">Reset password</button>
                    </form>
                    <form action={setUserStatus} className="flex gap-1">
                      <input type="hidden" name="userId" value={user.id} />
                      <input type="hidden" name="status" value={user.status === "active" ? "inactive" : "active"} />
                      <button className="text-xs underline">{user.status === "active" ? "Nonaktifkan" : "Aktifkan"}</button>
                    </form>
                    <form action={deleteTenantUser}>
                      <input type="hidden" name="userId" value={user.id} />
                      <ConfirmSubmitButton
                        message={`Hapus permanen user ${user.name}? Tindakan ini tidak bisa dibatalkan.`}
                        className="text-xs text-red-600 underline"
                      >
                        Hapus
                      </ConfirmSubmitButton>
                    </form>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">Relasi Parent - Student</h2>
        <p className="mt-1 text-xs text-slate-500">Akses parent dibatasi hanya pada siswa yang tertaut aktif.</p>
        <form action={linkParentToStudent} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <select name="guardianProfileId" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">Pilih parent</option>
            {guardianProfiles.map((profile) => (
              <option key={profile.id} value={profile.id}>{profile.user.name} ({profile.guardian.name})</option>
            ))}
          </select>
          <select name="studentId" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">Pilih siswa</option>
            {students.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}
          </select>
          <select name="relationship" className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="GUARDIAN">Guardian</option>
            <option value="FATHER">Ayah</option>
            <option value="MOTHER">Ibu</option>
            <option value="OTHER">Lainnya</option>
          </select>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label><input type="checkbox" name="canViewProgress" value="1" defaultChecked /> Progres</label>
            <label><input type="checkbox" name="canViewAttendance" value="1" defaultChecked /> Presensi</label>
            <label><input type="checkbox" name="canViewSchedule" value="1" defaultChecked /> Jadwal</label>
            <label><input type="checkbox" name="canBook" value="1" /> Booking</label>
            <label><input type="checkbox" name="canPay" value="1" defaultChecked /> Bayar</label>
          </div>
          <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white sm:col-span-2 lg:col-span-4">Tautkan</button>
        </form>

        <div className="mt-4 space-y-2">
          {links.length === 0 && <p className="text-sm text-slate-500">Belum ada relasi.</p>}
          {links.map((link) => (
            <div key={link.id} className="flex flex-wrap justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
              <span>{link.guardian.name} → {link.student.name}</span>
              <span className="text-xs text-slate-500">
                {link.status} · {link.relation} · {link.isPrimary ? "utama" : "-"}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
