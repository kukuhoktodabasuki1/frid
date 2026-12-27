import Link from "next/link";

const features = [
  {
    title: "Operasional Terintegrasi",
    desc: "Kelola siswa, tutor, kelas, jadwal, dan cabang dalam satu platform yang saling terhubung.",
    icon: (
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M3 7.5 12 3l9 4.5-9 4.5L3 7.5Z" />
        <path d="M7 9.8V14c0 1.7 2.2 3 5 3s5-1.3 5-3V9.8" />
      </svg>
    ),
  },
  {
    title: "Jadwal & Sesi Fleksibel",
    desc: "Dukung kelas reguler, privat, kelompok kecil, hingga booking fleksibel dengan kontrol bentrok.",
    icon: (
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8">
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M16 3v4M8 3v4M3 10h18" />
      </svg>
    ),
  },
  {
    title: "Paket & Entitlement",
    desc: "Atur kuota sesi, masa berlaku, dan konsumsi paket otomatis setiap sesi selesai.",
    icon: (
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M20 7 10 17l-4-4" />
        <circle cx="12" cy="12" r="9" />
      </svg>
    ),
  },
  {
    title: "Tagihan & Pembayaran",
    desc: "Invoice otomatis saat paket di-assign, pencatatan bukti bayar, dan verifikasi yang rapi.",
    icon: (
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
        <path d="M14 3v5h5M9 13h6M9 17h4" />
      </svg>
    ),
  },
  {
    title: "Pembelajaran Hybrid",
    desc: "Mendukung pembelajaran offline, online, maupun hybrid dengan pencatatan presensi per siswa.",
    icon: (
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M4 6h10a2 2 0 0 1 2 2v8H6a2 2 0 0 1-2-2V6Z" />
        <path d="M16 10h2a2 2 0 0 1 2 2v4h-4v-6Z" />
        <path d="M8 20h10" />
      </svg>
    ),
  },
  {
    title: "Akses Berbasis Peran",
    desc: "Kontrol akses untuk owner, admin, tutor, keuangan, siswa, hingga orang tua dengan batasan yang jelas.",
    icon: (
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M12 3 20 6v5c0 5-3.5 7.5-8 10-4.5-2.5-8-5-8-10V6l8-3Z" />
        <path d="m9 12 2 2 4-5" />
      </svg>
    ),
  },
];

const modules = [
  "Manajemen Siswa & Orang Tua",
  "Program, Mapel & Paket",
  "Kelas, Jadwal & Booking",
  "Presensi & Sesi Belajar",
  "Invoice & Pembayaran",
  "Laporan & Dashboard",
  "Multi-Cabang",
  "Roles & Permissions",
];

const steps = [
  {
    n: "01",
    title: "Siapkan organisasi",
    desc: "Buat profil lembaga, cabang, program, dan paket belajar sesuai model bisnis Anda.",
  },
  {
    n: "02",
    title: "Jalankan operasional",
    desc: "Daftarkan siswa, atur kelas dan jadwal, lalu jalankan sesi belajar online maupun offline.",
  },
  {
    n: "03",
    title: "Pantau & kembangkan",
    desc: "Lacak kehadiran, kuota, pembayaran, dan laporan operasional dalam satu dashboard.",
  },
];

export default function Home() {
  return (
    <main className="min-h-screen bg-[#f7faf9] text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-[#f7faf9]/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-sm font-bold text-white">
              BT
            </span>
            <div className="leading-tight">
              <p className="text-base font-bold tracking-tight text-slate-900">Bimbel Terpadu</p>
              <p className="text-[11px] text-slate-500">Education Management System</p>
            </div>
          </Link>
          <nav className="hidden items-center gap-7 text-sm text-slate-600 md:flex">
            <a href="#fitur" className="hover:text-slate-900">Fitur</a>
            <a href="#modul" className="hover:text-slate-900">Modul</a>
            <a href="#cara-kerja" className="hover:text-slate-900">Cara Kerja</a>
          </nav>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="hidden rounded-lg px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 sm:inline-flex"
            >
              Masuk
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-teal-800"
            >
              Coba Demo
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute -top-24 right-0 h-96 w-96 rounded-full bg-teal-100/70 blur-3xl" />
          <div className="absolute top-40 -left-16 h-72 w-72 rounded-full bg-amber-100/70 blur-3xl" />
        </div>
        <div className="mx-auto grid max-w-7xl gap-12 px-5 py-16 sm:px-8 lg:grid-cols-2 lg:items-center lg:py-24">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-semibold tracking-wide text-teal-800">
              <span className="h-1.5 w-1.5 rounded-full bg-teal-600" />
              Platform SaaS untuk Bimbingan Belajar
            </p>
            <h1 className="mt-6 text-4xl font-extrabold leading-[1.1] tracking-tight text-slate-900 sm:text-5xl">
              Kelola bimbel Anda,{" "}
              <span className="text-teal-700">lebih rapi dan terintegrasi.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-slate-600 sm:text-lg">
              Satu sistem untuk operasional, akademik, jadwal, pembayaran, dan perkembangan siswa.
              Dibangun untuk mendukung kelas reguler, privat, online, maupun hybrid.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                href="/login"
                className="inline-flex items-center rounded-xl bg-teal-700 px-6 py-3.5 text-sm font-semibold text-white shadow-sm hover:bg-teal-800"
              >
                Masuk ke Dashboard
                <svg viewBox="0 0 24 24" className="ml-2 h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
              </Link>
              <a
                href="#fitur"
                className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-6 py-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Lihat Fitur
              </a>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-500">
              <span className="flex items-center gap-2">
                <span className="text-teal-600">●</span> Multi-cabang
              </span>
              <span className="flex items-center gap-2">
                <span className="text-teal-600">●</span> Hybrid learning
              </span>
              <span className="flex items-center gap-2">
                <span className="text-teal-600">●</span> Berbasis peran
              </span>
            </div>
          </div>

          {/* Product preview card */}
          <div className="relative">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xl shadow-slate-200/50 sm:p-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">Ringkasan Hari Ini</p>
                  <p className="text-xs text-slate-500">Cabang Utama</p>
                </div>
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
                  Operasional aktif
                </span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {[
                  ["Siswa aktif", "128"],
                  ["Sesi hari ini", "12"],
                  ["Paket aktif", "96"],
                  ["Invoice", "54"],
                  ["Hadir hari ini", "89%"],
                  ["Pendapatan", "Rp 12,4 jt"],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-slate-50 p-4">
                    <p className="text-[11px] font-medium text-slate-500">{label}</p>
                    <p className="mt-1 text-lg font-bold text-slate-900">{value}</p>
                  </div>
                ))}
              </div>
              <div className="mt-4 rounded-xl border border-slate-100 p-4">
                <p className="text-xs font-semibold text-slate-700">Sesi mendatang</p>
                <div className="mt-3 space-y-3">
                  {[
                    ["Matematika — Kelas SMA 12", "14:00 • Offline", "8 siswa"],
                    ["B. Inggris — Privat", "16:00 • Online", "1 siswa"],
                    ["IPA — Kelompok SMP", "18:30 • Hybrid", "5 siswa"],
                  ].map(([name, time, info]) => (
                    <div key={name} className="flex items-center justify-between gap-3 text-sm">
                      <div className="flex items-center gap-3">
                        <span className="h-2 w-2 rounded-full bg-teal-500" />
                        <div>
                          <p className="font-medium text-slate-800">{name}</p>
                          <p className="text-xs text-slate-500">{time}</p>
                        </div>
                      </div>
                      <span className="shrink-0 text-xs text-slate-500">{info}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Highlights strip */}
      <section className="border-y border-slate-200 bg-white">
        <div className="mx-auto grid max-w-7xl gap-6 px-5 py-8 sm:grid-cols-3 sm:px-8">
          {[
            ["Untuk siapa", "Bimbel, learning center, kursus, hingga private tutoring center."],
            ["Model belajar", "Offline, online, dan hybrid dalam satu alur kerja."],
            ["Model bisnis", "SaaS multi-tenant, siap untuk satu atau banyak cabang."],
          ].map(([title, desc]) => (
            <div key={title} className="flex gap-4">
              <div className="mt-1 h-2 w-2 shrink-0 rounded-full bg-teal-600" />
              <div>
                <p className="text-sm font-semibold text-slate-900">{title}</p>
                <p className="mt-1 text-sm leading-6 text-slate-600">{desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Features */}
      <section id="fitur" className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold tracking-wide text-teal-700">Fitur Utama</p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Semua yang dibutuhkan untuk menjalankan bimbel
          </h2>
          <p className="mt-4 text-base leading-7 text-slate-600">
            Dari pendaftaran siswa sampai laporan pembayaran, setiap proses terhubung agar tim Anda
            bisa fokus mengajar, bukan mengurus administrasi.
          </p>
        </div>
        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div
              key={f.title}
              className="rounded-2xl border border-slate-200 bg-white p-6 transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                {f.icon}
              </div>
              <h3 className="mt-4 text-base font-semibold text-slate-900">{f.title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Modules */}
      <section id="modul" className="bg-slate-900 py-20 text-white">
        <div className="mx-auto grid max-w-7xl gap-12 px-5 sm:px-8 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-sm font-semibold tracking-wide text-teal-300">Modul Sistem</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
              Satu platform, lengkap dari depan sampai belakang
            </h2>
            <p className="mt-4 text-base leading-7 text-slate-300">
              Bimbel Terpadu dirancang modular agar mudah dikembangkan mengikuti pertumbuhan
              lembaga — mulai dari operasional inti hingga analitik lanjutan.
            </p>
            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              {modules.map((m) => (
                <div key={m} className="flex items-center gap-3 rounded-lg bg-white/5 px-4 py-3">
                  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-teal-300" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="m5 12 4 4 10-9" />
                  </svg>
                  <span className="text-sm text-slate-100">{m}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-6 sm:p-8">
            <p className="text-sm font-semibold text-teal-200">Dukungan peran pengguna</p>
            <p className="mt-2 text-sm leading-6 text-slate-300">
              Setiap peran mendapat akses sesuai tanggung jawabnya, dengan jejak aktivitas yang bisa ditelusuri.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              {[
                "Owner",
                "Branch Manager",
                "Admin",
                "Academic Coordinator",
                "Tutor",
                "Finance",
                "Student",
                "Parent",
              ].map((role) => (
                <span
                  key={role}
                  className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200"
                >
                  {role}
                </span>
              ))}
            </div>
            <div className="mt-8 grid grid-cols-2 gap-4 border-t border-white/10 pt-6">
              <div>
                <p className="text-2xl font-bold text-white">Multi-tenant</p>
                <p className="mt-1 text-sm text-slate-400">Data tiap lembaga terisolasi aman.</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-white">Configurable</p>
                <p className="mt-1 text-sm text-slate-400">Kebijakan bisnis diatur per lembaga.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="cara-kerja" className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold tracking-wide text-teal-700">Cara Kerja</p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Mulai kelola bimbel dalam 3 langkah
          </h2>
        </div>
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {steps.map((s) => (
            <div key={s.n} className="relative rounded-2xl border border-slate-200 bg-white p-7">
              <p className="text-3xl font-extrabold text-teal-100">{s.n}</p>
              <h3 className="mt-3 text-lg font-semibold text-slate-900">{s.title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-7xl px-5 pb-20 sm:px-8">
        <div className="relative overflow-hidden rounded-3xl bg-teal-700 px-8 py-14 text-center text-white sm:px-14">
          <div className="pointer-events-none absolute -top-10 -right-10 h-40 w-40 rounded-full bg-white/10" />
          <div className="pointer-events-none absolute -bottom-10 -left-10 h-40 w-40 rounded-full bg-white/10" />
          <p className="text-sm font-semibold tracking-wide text-teal-100">Siap mencoba?</p>
          <h2 className="mx-auto mt-3 max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl">
            Bawa operasional bimbel Anda ke satu sistem yang rapi
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-base leading-7 text-teal-50">
            Lihat langsung alur pengelolaan siswa, kelas, jadwal, hingga pembayaran melalui akun demo.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-4">
            <Link
              href="/login"
              className="inline-flex items-center rounded-xl bg-white px-6 py-3.5 text-sm font-semibold text-teal-800 shadow-sm hover:bg-teal-50"
            >
              Masuk ke Demo
            </Link>
            <a
              href="#fitur"
              className="inline-flex items-center rounded-xl border border-white/30 px-6 py-3.5 text-sm font-semibold text-white hover:bg-white/10"
            >
              Pelajari Fitur
            </a>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-5 py-8 sm:flex-row sm:items-center sm:px-8">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 text-xs font-bold text-white">
              BT
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-900">Bimbel Terpadu</p>
              <p className="text-xs text-slate-500">Sistem Manajemen Bimbingan Belajar</p>
            </div>
          </div>
          <p className="text-xs text-slate-500">
            © 2026 Bimbel Terpadu. Dibangun untuk operasional bimbel yang lebih baik.
          </p>
        </div>
      </footer>
    </main>
  );
}
