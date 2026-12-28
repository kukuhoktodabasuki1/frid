import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { logoutAction } from "@/app/actions/auth";
import { PERMISSIONS, type PermissionKey } from "@/lib/permissions";

export const instant = false;

const STAFF_ROLES = new Set([
  "PLATFORM_SUPER_ADMIN",
  "ORGANIZATION_OWNER",
  "BRANCH_MANAGER",
  "ADMIN",
  "ACADEMIC_COORDINATOR",
  "FINANCE",
]);

const nav: Array<[string, string, PermissionKey, boolean?]> = [
  ["/dashboard", "Dashboard", PERMISSIONS.TENANT_SETTINGS_READ],
  ["/admissions", "Admission & Workflow", PERMISSIONS.TENANT_LEAD_READ, true],
  ["/students", "Siswa", PERMISSIONS.TENANT_STUDENT_READ],
  ["/tutors", "Tutor", PERMISSIONS.TENANT_USER_READ],
  ["/packages", "Paket", PERMISSIONS.TENANT_PACKAGE_READ],
  ["/classes", "Kelas & Sesi", PERMISSIONS.TENANT_CLASS_READ],
  ["/admin/classrooms", "Ruang Kelas", PERMISSIONS.TENANT_CLASS_READ],
  ["/scan", "Scan Kartu", PERMISSIONS.TENANT_ATTENDANCE_CREATE],
  ["/schedule", "Jadwal", PERMISSIONS.TENANT_SCHEDULE_READ],
  ["/academic", "Akademik", PERMISSIONS.TENANT_PROGRAM_READ, true],
  ["/programs", "Program & Kurikulum", PERMISSIONS.TENANT_PROGRAM_READ, true],
  ["/invoices", "Invoice", PERMISSIONS.TENANT_INVOICE_READ],
  ["/payments", "Pembayaran", PERMISSIONS.TENANT_PAYMENT_READ],
  ["/billing-monthly", "Tagihan Bulanan", PERMISSIONS.TENANT_INVOICE_READ, true],
  ["/subscription", "Langganan & Usage", PERMISSIONS.TENANT_SETTINGS_READ, true],
  ["/notifications", "Notifikasi WA", PERMISSIONS.TENANT_SETTINGS_READ, true],
  ["/organization", "Organisasi", PERMISSIONS.TENANT_ORGANIZATION_READ, true],
  ["/admin/tenant", "Tenant & Config", PERMISSIONS.TENANT_SETTINGS_READ, true],
  ["/admin/workflows", "Konfigurasi Workflow", PERMISSIONS.TENANT_SETTINGS_UPDATE, true],
  ["/access", "Roles & Access", PERMISSIONS.TENANT_ROLE_ASSIGN],
  ["/admin/identifiers", "Kode & ID", PERMISSIONS.TENANT_STUDENT_UPDATE, true],
  ["/audit", "Audit Log", PERMISSIONS.TENANT_SETTINGS_READ, true],
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const isStaff = session.roles.some((role) => STAFF_ROLES.has(role));
  const visibleNav = nav
    .filter(([, , permission, staffOnly]) => session.permissions.includes(permission) && (!staffOnly || isStaff))
    .map(([href, label]) => [href, label] as [string, string]);

  if (session.guardianId) {
    visibleNav.unshift(["/portal", "Portal Orang Tua"]);
  } else if (session.studentId) {
    visibleNav.unshift(["/portal", "Tagihan Saya"]);
  }

  return (
    <div className="sensor-grid min-h-screen text-slate-900 md:flex">
      <aside className="w-full border-b border-slate-200 bg-white/90 px-4 py-4 backdrop-blur-sm md:w-64 md:shrink-0 md:border-b-0 md:border-r md:py-6">
        <div className="flex items-center justify-between gap-3 md:block">
          <div>
            <p className="text-lg font-bold">Bimbel Tab</p>
            <p className="text-xs text-slate-500">MVP v0</p>
          </div>
          <details className="relative md:hidden">
            <summary className="cursor-pointer list-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
              Menu
            </summary>
            <div className="absolute right-0 z-30 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
              <nav className="flex max-h-[65vh] flex-col overflow-y-auto">
                {visibleNav.map(([href, label]) => (
                  <Link key={href} href={href} className="rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">{label}</Link>
                ))}
              </nav>
              <div className="mt-2 border-t border-slate-100 px-2 pt-2 text-xs text-slate-500">
                <p className="font-medium text-slate-700">{session.name}</p>
                <p className="truncate">{session.email}</p>
                <Link href="/profile" className="mt-1 inline-block text-teal-700 hover:underline">Profil &amp; Password</Link>
              </div>
              <form action={logoutAction} className="p-2">
                <button className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50">Keluar</button>
              </form>
            </div>
          </details>
        </div>
        <nav className="mt-5 hidden flex-col gap-1 md:mt-8 md:flex">
          {visibleNav.map(([href, label]) => (
            <Link key={href} href={href} className="rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">{label}</Link>
          ))}
        </nav>
        <div className="mt-6 hidden text-xs text-slate-500 md:block">
          <p className="font-medium text-slate-700">{session.name}</p>
          <p>{session.email}</p>
          <p className="mt-1">{session.roles.join(", ")}</p>
          <Link href="/profile" className="mt-2 inline-block text-teal-700 hover:underline">Profil &amp; Password</Link>
          <p className="mt-3 sensor-indicator"><span className="sensor-dot" /> Sensor Grid Aktif</p>
        </div>
        <form action={logoutAction} className="mt-4 hidden md:block">
          <button className="rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50">Keluar</button>
        </form>
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-8">{children}</main>
    </div>
  );
}
