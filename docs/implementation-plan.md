# Rencana Implementasi — Bimbel Tab

Dokumen ini menerjemahkan arsitektur domain menjadi rencana eksekusi teknis. Status: **draft kerja (F0 belum dimulai)**.

## 1. Keputusan Fondasi

| Keputusan | Pilihan | Alasan singkat |
|---|---|---|
| Stack | Laravel + Inertia (Vue/React dipilih saat bootstrap) | Ekosistem matang untuk multi-tenant, billing, RBAC, admin panel |
| Arsitektur | Modular monolith | Satu deploy, batas domain tegas, kompleksitas operasional rendah |
| Multi-tenant | Shared DB + `tenant_id` | Sederhana, murah, mudah di-query; butuh disiplin scope |
| Cakupan awal | SaaS Platform + Core Bimbel (F1A + F1B) | Nilai end-to-end paling cepat, tetap dipotong per milestone |

## 2. Domain Produk

### 2.1 SaaS Platform Management (penyedia platform)
1. Tenant Management — registrasi & pengelolaan lembaga
2. Subscription Plan — pengaturan paket SaaS
3. Subscription Management — aktivasi & perpanjangan
4. Feature Management — fitur berdasarkan paket
5. Usage Management — monitoring penggunaan
6. Platform User — administrator platform
7. Platform Analytics — statistik penggunaan
8. Support Management — layanan bantuan
9. Audit Log — aktivitas platform

### 2.2 Bimbel Business Management (per lembaga/tenant)
1. Organization Management — pengelolaan organisasi
2. Branch Management — pengelolaan cabang
3. CRM & Admission — calon siswa
4. Student Management — data siswa
5. Academic Management — program & kurikulum
6. Product & Package — produk & paket belajar
7. Class Management — kelas & kelompok belajar
8. Tutor Management — pengelolaan tutor
9. Scheduling — jadwal & booking
10. Learning Management — materi, tugas, ujian
11. Attendance — presensi
12. Entitlement — hak belajar & konsumsi paket
13. Billing & Payment — tagihan & pembayaran
14. Finance — pendapatan & pengeluaran
15. Communication — pengumuman & notifikasi
16. Analytics — laporan operasional

## 3. Struktur Proyek (Modular Monolith)

```text
app/
  Modules/
    Platform/
      Tenants/
      Plans/
      Subscriptions/
      Features/
      Usage/
      PlatformUsers/
      PlatformAnalytics/
      Support/
      Audit/
    Bimbel/
      Organization/
      Branches/
      Crm/
      Students/
      Academic/
      Products/
      Classes/
      Tutors/
      Scheduling/
      Learning/
      Attendance/
      Entitlements/
      Billing/
      Finance/
      Communication/
      Analytics/
  Core/
    Tenancy/        # resolve tenant, global scope, tenant context
    Auth/           # dual guard/session, impersonation
    Rbac/           # roles/permissions/policies
    FeatureFlags/   # evaluasi fitur efektif per tenant
    Audit/          # audit logger + actor context
    Inertia/        # shared props/middleware
    Support/        # base model, enums, helpers
routes/
  platform.php      # panel penyedia
  app.php           # panel tenant (lembaga)
resources/js/
  Pages/Platform/...
  Pages/App/...
  Components/...
```

**Konvensi per modul** (konsisten): `Models/`, `Actions/`, `Http/Controllers/`, `Http/Requests/`, `Policies/`, `Events/`, `Listeners/`, `DTOs/`, `routes.php`, `Migrations/`.

Aturan: komunikasi lintas modul lewat Action/Contract/Event eksplisit (bukan query model modul lain secara liar).

## 4. Fondasi Lintas-Domain (F0 — prasyarat)

### 4.1 Tenancy
- Tabel `tenants` (platform-owned). Semua tabel tenant-scoped wajib punya `tenant_id` (indexed; masuk unique key yang relevan).
- Trait `BelongsToTenant` + global scope otomatis; blokir query tanpa konteks tenant.
- Resolver konteks: subdomain/domain tenant *atau* sesi tenant terpilih (untuk platform admin). Konteks disimpan di request/container.
- Primary key pakai ULID/UUID (hindari enumerasi lintas tenant).

### 4.2 Auth & Identity (dua konteks)
- `platform_users` (penyedia) dan `users` (member lembaga) dipisah domain/guard.
- Login tenant-scoped; platform admin bisa impersonasi tenant dengan audit.

### 4.3 RBAC
- Platform roles (awal): `super_admin`, `operator`, `support`, `finance`.
- Tenant roles (awal): `owner`, `branch_admin`, `academic`, `tutor`, `finance`, `admission`.
- Permission per aksi/modul; enforcement via policy + middleware.

### 4.4 Feature Flags & Plan Limit
- Fitur efektif = `plan_features` + override subscription/tenant.
- Gate: middleware/gate (`feature:learning`, `feature:crm`, dst).
- Limit (max siswa/cabang/tutor/storage) dievaluasi terpusat.

### 4.5 Audit Log
- Append-only: actor, tenant, aksi, resource, before/after (ringkas), IP, timestamp.
- Dipakai oleh platform & tenant.

### 4.6 Eventing
- Domain event internal (Laravel events) untuk integrasi antar modul.
- Contoh: `TenantProvisioned`, `SubscriptionActivated`, `StudentEnrolled`, `EntitlementIssued`, `EntitlementConsumed`, `AttendanceRecorded`.

### 4.7 UI Shell
- Dua layout Inertia: **Platform Panel** dan **Tenant App**.
- Navigasi digerakkan oleh permission + feature flag.

## 5. Batas Domain & Relasi Kunci

| Domain | Modul inti | Bergantung pada | Output/kontrak |
|---|---|---|---|
| Platform | Tenants, Plans, Features | Core | tenant aktif, katalog plan/fitur |
| Platform | Subscriptions | Tenants, Plans, Features | status langganan, fitur efektif, limit |
| Platform | Usage | Subscriptions, event modul bimbel | meter & enforcement kuota |
| Platform | PlatformUsers, Audit, Support, PlatformAnalytics | Core | operasi & observabilitas platform |
| Bimbel fondasi | Organization, Branches | Tenants | struktur lembaga |
| Bimbel komersial | CRM, Products, Billing | Branches, Students | lead→siswa, paket, tagihan |
| Bimbel akademik | Academic, Classes, Tutors, Scheduling | Branches, Products | program, kelas, jadwal |
| Bimbel delivery | Attendance, Learning, Entitlements | Scheduling, Products, Billing | presensi, materi/tugas, konsumsi hak |
| Bimbel pendukung | Finance, Communication, Analytics | Billing, event operasional | laporan uang, notifikasi, KPI |

**Aturan penting:** `Entitlement` adalah jembatan komersial → akademik. Hak belajar berasal dari paket/enrollment/billing; dikonsumsi oleh attendance/sesi/learning.

## 6. Roadmap Eksekusi

### F0 — Bootstrap & Fondasi
1. Setup project (Laravel, Inertia, auth scaffold, DB/queue/cache/storage, formatter/test).
2. Skeleton modul + loader route/migration.
3. Core: Tenancy + Auth dual-context + RBAC + Audit + FeatureFlags.
4. Layout Inertia Platform/Tenant + komponen dasar.
5. Seed dev (1 platform admin, 1 tenant demo).

**Selesai bila:** login platform & tenant jalan; data tenant A tidak bocor ke B; audit tercatat; gate fitur bekerja.

### F1A — SaaS Platform + Onboarding Tenant
1. **Tenant Management** — provision tenant, profil, status (trial/active/suspended), onboarding.
2. **Platform User** — manajemen user/role platform.
3. **Subscription Plan** — CRUD plan, harga, siklus, limit.
4. **Feature Management** — katalog fitur + mapping plan-feature.
5. **Subscription Management** — aktivasi/trial, perpanjangan, upgrade/downgrade, expire/suspend.
6. **Usage Management** — definisi meter, pencatatan, enforcement limit.
7. **Audit Log** (view platform) + **Support Management** (MVP tiket) + **Platform Analytics** (dashboard dasar).

**Selesai bila:** tenant bisa dibuat, diberi plan, fitur/limit aktif & ter-enforce, status langganan mengontrol akses.

### F1B — Core Bimbel Operasional
1. **Organization Management** — profil lembaga, pengaturan.
2. **Branch Management** — cabang, jam operasional.
3. **Student Management** — siswa, wali/kontak, status.
4. **Tutor Management** — profil, ketersediaan, penugasan.
5. **Academic Management** (minimum) — program/jenjang/subject.
6. **Product & Package** (minimum) — paket, kuota sesi/jam, harga, masa berlaku.
7. **Class Management** — kelas/kelompok, kapasitas, enrollment.
8. **Scheduling** — sesi/jadwal, booking, deteksi konflik (tutor/ruang/waktu).
9. **Attendance** — presensi siswa & tutor per sesi.
10. **Entitlement** — terbitkan hak dari paket/enrollment; saldo & konsumsi; validasi saat booking/attendance.

**Selesai bila (alur end-to-end):** tenant aktif → buat cabang/program/paket → daftarkan siswa → buat kelas & jadwal → catat hadir → entitlement berkurang/tervalidasi.

### F2 — Komersialisasi & Pembelajaran
- CRM & Admission (lead, pipeline, trial, konversi).
- Billing & Payment (invoice, pembayaran, status, reminder; gateway menyusul).
- Learning Management (materi, tugas, ujian dasar).
- Communication (pengumuman, template notifikasi; email dulu, WA/SMS sebagai adapter).
- Finance (pemasukan/pengeluaran, kategori, ringkasan).

### F3 — Insight & Hardening
- Bimbel Analytics + pendalaman Platform Analytics.
- Support/SLA lanjutan, export data, retensi/arsip.
- Hardening: observability, performa query `tenant_id`, idempotency job/event, backup & kebijakan data.

## 7. Urutan Implementasi Praktis (per slice)

Kerjakan vertikal per slice (migration + model + action + policy + controller/request + page Inertia + test), bukan semua tabel dulu.

1. **F0** fondasi (wajib).
2. **Platform slice**: Tenants → Plans/Features → Subscriptions → FeatureGate/limit enforcement → PlatformUsers/Audit.
3. **Org data slice**: Organization/Branch → Student → Tutor → Academic.
4. **Commercial-min slice**: Product & Package (cukup untuk entitlement).
5. **Operational slice**: Class → Scheduling → Attendance.
6. **Entitlement slice**: terbit/konsumsi/expire + kait ke attendance/scheduling.
7. **Observability slice**: Usage metering + Platform Analytics/Support MVP.

Tiap slice wajib punya test fitur, termasuk **uji isolasi tenant** (tenant A tidak bisa baca/tulis data tenant B).

## 8. Risiko & Keputusan Terbuka

- **Identitas user**: pisah `platform_users` dan `users` (rekomendasi) karena domain/siklus hidup berbeda.
- **Model entitlement**: berbasis sesi/jam/masa aktif; aturan konsumsi (per hadir vs per booking); rollover/expire — perlu spesifikasi bisnis.
- **Billing source of truth**: entitlement terbit dari pembayaran lunas, dari enrollment, atau dari langganan tenant.
- **Penamaan**: bedakan tegas `Plan` (platform) vs `Package` (bimbel) di kode & UI.
- **Notifikasi**: channel awal (email) + abstraksi provider.
- **Locale**: Bahasa Indonesia, zona waktu per cabang/tenant.
- **Matriks RBAC awal**: perlu dikunci agar policy konsisten sejak F0/F1.

## 9. Definisi Selesai per Slice

- [ ] Migration & model (termasuk `tenant_id` + index/unique yang benar).
- [ ] Action/use-case + validasi request.
- [ ] Policy/permission + feature gate.
- [ ] Controller + route + Inertia page (list/detail/form seperlunya).
- [ ] Event/audit untuk aksi penting.
- [ ] Test fitur: happy path, otorisasi, isolasi tenant, validasi.
- [ ] Tidak ada query tenant-scoped yang bypass scope tanpa alasan eksplisit & teruji.
