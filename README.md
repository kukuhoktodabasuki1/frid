# Bimbel Tab — MVP v0

Sistem manajemen bimbingan belajar (multi-tenant, single-cabang) berbasis Next.js 16 + Prisma + PostgreSQL.

## Fitur yang sudah diterapkan (vertical slice MVP)

- Login + session cookie + RBAC berbasis permission (9 role sistem: Platform Super Admin, Organization Owner, Branch Manager, Admin, Academic Coordinator, Tutor, Finance, Student, Parent/Guardian).
- Permission per modul/aksi, akses branch-level, data ownership tutor, akses self student, dan akses parent-child berbasis relasi aktif.
- Halaman **Roles & Access** untuk membuat user (email duplikat ditolak), assign role/cabang, reset password, menonaktifkan/mengaktifkan, menghapus user (dengan pengaman owner terakhir), dan menautkan parent ke student.
- Halaman **Profil & Password** (`/profile`) untuk setiap user mengubah password-nya sendiri (verifikasi password lama).
- Isolasi data per `tenantId` pada query utama (master data, siswa, paket, kelas, sesi, invoice, payment).
- Master data: tenant, cabang default, mapel, pengguna, role, paket belajar.
- Siswa + relasi orang tua (field `parentName`), status siswa.
- Tutor + akun login otomatis (kata sandi awal: `tutor123`).
- Paket belajar dengan kuota sesi + masa berlaku.
- Assign paket ke siswa: membuat `StudentPackage`, `EntitlementLedger` kredit awal, dan `Invoice`.
- Kelas, pendaftaran siswa ke kelas, sesi grup/privat, tautan meeting.
- Absensi per sesi dan tombol tandai selesai: memotong kuota hanya untuk siswa berstatus `present`.
- Ledger kuota append-only dengan idempotency key (debit ganda dicegah).
- Invoice + pencatatan pembayaran + verifikasi/tolak oleh admin keuangan.
- **Tagihan Bulanan Otomatis** (`/billing-monthly`):
  - Model `MonthlyBillingPlan` per siswa (judul, nominal, diskon, tanggal jatuh tempo 1–28, rentang `startPeriod`–`endPeriod`, status `active`/`paused`/`stopped`).
  - Invoice bulan berjalan dibuat otomatis mulai tanggal 1 saat aplikasi diakses (`ensureCurrentMonthlyInvoices`) — idempotent dijamin unique index `(tenantId, monthlyPlanId, billingPeriod)`.
  - Tombol generate manual per periode bulan + pengaturan `autoBillingEnabled`, `billingDueDay`, dan `billingBankInfo` per tenant.
- **Portal Orang Tua (`/portal`) — Pembayaran oleh Wali**:
  - Login akun wali murni otomatis diarahkan ke `/portal`.
  - Menampilkan ringkasan tagihan, info rekening pembayaran, daftar invoice anak, dan riwayat pembayaran.
  - Pembayaran penuh atau sebagian (cicilan) dengan metode transfer/QRIS/tunai dan nomor referensi (wajib untuk non-tunai), tersimpan sebagai `pending` dengan `idempotencyKey` (anti klik ganda).
  - Pengajuan `pending` memesan sisa tagihan sehingga tidak bisa dibayar melebihi sisa sebelum diverifikasi.
  - Orang tua dapat membatalkan pengajuan `pending` miliknya. Mengikuti izin `StudentGuardian.canPay` dan relasi aktif.
  - Verifikasi/tolak oleh Finance/Owner di `/payments` otomatis memperbarui `paidAmount`, `balanceAmount`, dan status invoice (`paid`/`partial`/`overdue`).
- **Lead, Admission & Registration Workflow** (`/admissions` + `/admin/workflows`):
  - Tiga modul terkonfigurasi per tenant (`TenantWorkflowConfig`): **Lead Management** (funnel prospek, PIC, sumber, follow-up/trial), **Admission Management** (pengajuan & persetujuan dengan izin `tenant.admission.approve`), **Registration Workflow** (verifikasi hingga pendaftaran).
  - Tahapan dapat diedit lewat format `kunci|Label` per baris di `/admin/workflows`, beserta aturan `requireApproval` dan `autoCreateStudentOnEnroll`.
  - Setiap perpindahan tahap tercatat di `AdmissionEvent` dan `AuditLog`; tahap akhir registrasi mengonversi prospek menjadi `Student` (kode prospek ikut dibawa bila belum dipakai).
  - Izin baru: `tenant.lead.*`, `tenant.admission.*`, `tenant.registration.*` (disinkronkan lewat `npm run db:seed`).
- **Kode & ID Unik Administrator** (`/admin/identifiers`): edit kode unik siswa & prospek dengan unique index `(tenantId, code)`, ID internal tetap read-only.
- **Scan Kartu RFID** (`/scan`): reader RFID USB mengirim UID kartu sebagai teks + Enter; kehadiran siswa otomatis dicatat pada sesi terdekat hari ini (bisa dibatalkan/diubah lewat Kelas & Sesi). UID kartu per siswa didaftarkan di `/admin/identifiers` (unik per tenant) dan setiap scan tercatat di Audit Log. Demo: kartu `DEMO-CARD-001` untuk akun `student@bimbel.test` setelah `npm run db:seed`.
- **Mode Kiosk Scan** (`/kiosk`, publik tanpa login): tampilan scan ringkas untuk perangkat di depan cabang; hanya menampilkan nama siswa dan status kehadiran (tanpa kuota, kode, atau tagihan). Untuk deployment multi-cabang buka `/kiosk?tenant=<slug>`; throttle scan per kartu mencegah spam.
- **Organisasi & Cabang** (`/organization`): profil organisasi (legal, kontak, alamat, branding, jam operasional default), manajemen cabang (status ACTIVE/INACTIVE/CLOSED dengan aturan minimal 1 cabang ACTIVE), dan penugasan staff per cabang.
- **Ruang Kelas & Jadwal** (`/admin/classrooms`): ruang per cabang (kapasitas, lokasi, status) dan jadwal pemakaian dengan validasi bentrok waktu.
- **Konfigurasi Akademik** (`/academic`): tahun ajaran + periode, kalender hari libur (organisasi/cabang), dan kebijakan organisasi berversi dengan histori perubahan.
- **Tenant & Config** (`/admin/tenant`): status tenant (ACTIVE/SUSPENDED/DEACTIVATED) dengan histori transisi, konfigurasi key-value berversi (nilai rahasia dienkripsi AES-256-GCM via `CONFIG_ENCRYPTION_KEY_BASE64`), histori perubahan, serta proteksi idempotency untuk aksi ganda.
- **Langganan & Usage** (`/subscription`): katalog plan (Basic/Pro/Enterprise dari seed), langganan tenant (berlaku sekarang atau dijadwalkan akhir periode), guard perubahan plan terhadap limit pemakaian, pembatalan/perpanjangan, pencatatan metrik pemakaian, alert otomatis 80%/100%, dan riwayat pemakaian.
- **Program & Kurikulum** (`/programs`): katalog program (status, jenjang, kurikulum, periode akademik), course per program, dan versi kurikulum.
- **Detail Siswa** (`/students/[id]`): profil lengkap siswa, data wali/orang tua, catatan, dokumen, paket, dan riwayat status.
- **Notifikasi WhatsApp** (`/notifications`): kirim WA ke wali lewat WhatsApp Cloud API (Meta), pengingat tagihan otomatis ke semua wali aktif siswa, outbox dengan status/error dan kirim ulang. Butuh `WHATSAPP_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID` (opsional template untuk pesan di luar jendela 24 jam).
- **Notifikasi masuk/pulang:** setiap scan kartu mencatat kehadiran **Masuk** atau **Pulang** (bergantian, dengan jeda minimal agar tidak dobel) dan otomatis mengirim WhatsApp ke wali aktif yang punya nomor. Riwayat masuk/pulang tampil di detail siswa.
- Modul organisasi/cabang/ruang kelas/akademik di atas adalah tahap pertama penggabungan subproyek `tenant-management/` ke aplikasi utama (PostgreSQL).
- **Sensor Grid** di halaman login dan tampilan utama (pola koordinat + indikator aktif, menghormati `prefers-reduced-motion`).
- Dashboard ringkasan dan audit log untuk aksi kritis.
- Server Actions dengan validasi role + `revalidatePath`.

## Yang belum ada (sesuai roadmap MVP lanjutan)

- Portal khusus per role dengan tampilan terpisah lengkap (portal pembayaran orang tua sudah tersedia; portal akademik terpisah menyusul).
- Notifikasi in-app dan email/WhatsApp.
- Upload file bukti bayar/materi (saat ini catatan teks).
- Jadwal berulang (recurring), deteksi bentrok, booking self-service.
- Laporan ekspor CSV/Excel, payment gateway, multi-cabang penuh.

## Menjalankan aplikasi

```bash
npm install
npx prisma migrate dev
npm run db:seed
npm run dev
```

Buka `http://localhost:3000`, lalu masuk dengan:

- Email: `owner@bimbel.test`
- Kata sandi: `admin123`

Akun demo role lain (kata sandi sama):

- `manager@bimbel.test` — Branch Manager
- `admin@bimbel.test` — Admin
- `academic@bimbel.test` — Academic Coordinator
- `tutor@bimbel.test` — Tutor
- `finance@bimbel.test` — Finance
- `student@bimbel.test` — Student
- `parent@bimbel.test` — Parent/Guardian

Platform Super Admin dibuat sebagai `PlatformUser` terpisah: `superadmin@bimbel.test` / `admin123` (belum ada panel platform khusus di UI).

## Script

- `npm run dev` — development server
- `npm run build` — production build + type check
- `npm run lint` — ESLint
- `npm run db:generate` — generate Prisma Client
- `npm run db:migrate` — migrasi schema
- `npm run db:seed` — seed data demo
- `npm run db:studio` — Prisma Studio

## Subproyek `tenant-management/`

Folder `tenant-management/` disalin dari proyek `bimbel oneclik` sebagai layanan mandiri (**NestJS + PostgreSQL + Prisma + BullMQ/Redis**), terpisah dari aplikasi utama Next.js di repo ini. Folder ini sudah dikecualikan dari `tsconfig.json`, `eslint.config.mjs`, dan `.gitignore` root agar tidak mengganggu `next build` / `tsc` / `lint` aplikasi utama.

- Lokasi: `bimbel tab/tenant-management` (memiliki `package.json`, `tsconfig.json`, dan `node_modules` sendiri).
- Menjalankan dari folder subproyek:
  ```bash
  cd tenant-management
  npm run build          # compile ke dist/
  npm run start:dev      # mode watch (NestJS)
  ```
- **Port:** di-set ke `PORT=3100` pada `.env` hasil salinan supaya tidak bentrok dengan `next dev` yang memakai port `3000` (base API: `http://localhost:3100/api/v1`).
- **Database:** `.env` hasil salinan masih menunjuk ke PostgreSQL yang sama dengan asalnya (`.../bimbel_oneclik?schema=tenant_management`) dan memakai Redis di `127.0.0.1:6379`. Sesuaikan `DATABASE_URL` di `tenant-management/.env` jika ingin memakai database/schema terpisah.

## Catatan keamanan MVP

- Ganti `AUTH_SECRET` di `.env` untuk lingkungan non-development.
- `DATABASE_URL` wajib menunjuk ke PostgreSQL. Data lama dari SQLite dapat disalin sekali dengan `scripts/import-sqlite.mjs` (dipakai otomatis di Railway saat `IMPORT_SQLITE_ON_BOOT=1` dan database masih kosong). Untuk produksi, aktifkan RLS/tenant scope tambahan.
- Semua aksi finansial dan kuota berjalan di transaksi Prisma; jangan menambahkan jalur update langsung tanpa audit/idempotency.
