import { io } from "next/cache";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { sessionWhere, studentWhere } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";

export const instant = false;

function money(value: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
}

function date(value: Date) {
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(value);
}

export default async function DashboardPage() {
  const context = await requirePermission(PERMISSIONS.TENANT_SETTINGS_READ);
  await io();
  const studentFilter = await studentWhere(context);
  const sessionFilter = await sessionWhere(context);
  const startOfDay = new Date(new Date().setHours(0, 0, 0, 0));

  const [students, activePackages, sessionsToday, invoices, revenue, lowQuota] = await Promise.all([
    prisma.student.count({ where: { ...studentFilter, status: "active" } }),
    prisma.studentPackage.count({
      where: {
        tenantId: context.tenantId,
        status: "active",
        student: studentFilter,
      },
    }),
    prisma.session.count({
      where: {
        ...sessionFilter,
        startsAt: { gte: startOfDay },
      },
    }),
    prisma.invoice.count({
      where: {
        tenantId: context.tenantId,
        student: studentFilter,
      },
    }),
    prisma.payment.aggregate({
      where: {
        tenantId: context.tenantId,
        status: "verified",
        student: studentFilter,
      },
      _sum: { amount: true },
    }),
    prisma.studentPackage.findMany({
      where: {
        tenantId: context.tenantId,
        status: "active",
        remainingQuota: { lte: 2 },
        student: studentFilter,
      },
      include: { student: true, package: true },
      take: 5,
    }),
  ]);

  const cards = [
    ["Siswa aktif", String(students)],
    ["Paket aktif", String(activePackages)],
    ["Sesi hari ini", String(sessionsToday)],
    ["Invoice", String(invoices)],
    ["Pendapatan terverifikasi", money(revenue._sum.amount || 0)],
  ];

  return (
    <div>
      <h1 className="text-2xl font-bold">Dashboard</h1>
      <p className="mt-1 text-sm text-slate-500">Ringkasan operasional sesuai scope akses Anda.</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-sm text-slate-500">{label}</p>
            <p className="mt-2 text-xl font-semibold">{value}</p>
          </div>
        ))}
      </div>
      <section className="mt-8 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">Sisa kuota menipis</h2>
        <div className="mt-3 space-y-2">
          {lowQuota.length === 0 && <p className="text-sm text-slate-500">Tidak ada.</p>}
          {lowQuota.map((sp) => (
            <div key={sp.id} className="flex justify-between border-b border-slate-100 py-2 text-sm last:border-0">
              <span>{sp.student.name} - {sp.package.name}</span>
              <span className="font-medium">{sp.remainingQuota} sesi</span>
            </div>
          ))}
        </div>
      </section>
      <p className="mt-6 text-xs text-slate-400">Waktu Lokal: {date(new Date())}</p>
    </div>
  );
}
