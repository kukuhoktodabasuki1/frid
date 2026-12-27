# PRD — Platform Bimbel / Tutoring (SaaS Multi-Tenant)

## 1. Overview

Platform SaaS multi-tenant untuk lembaga bimbingan belajar (“tenant”) guna mengelola kelas, penjadwalan, booking, paket, pembayaran, presensi, dan penyampaian pembelajaran lintas mode offline, online, dan hybrid. Platform mendukung operasional kelas reguler maupun private/fleksibel dalam satu sistem, dengan aturan bisnis yang dapat dikonfigurasi per tenant (harga, masa berlaku paket, aktivasi, pembayaran, pembatalan).

## 2. Goals

- Memungkinkan tenant menjalankan operasional regular dan private dalam satu sistem.
- Mendukung pembelajaran offline, online, dan hybrid dengan presensi serta manajemen sesi yang konsisten.
- Mendukung jadwal tetap (fixed schedule) dan booking fleksibel (flexible booking) dengan pengecekan konflik.
- Menyediakan paket dan kebijakan yang fleksibel serta dapat dikonfigurasi per tenant.
- Menyediakan kanal booking oleh admin dan oleh siswa/orang tua (sesuai pengaturan tenant).
- Menjamin isolasi data antar-tenant dan perilaku yang dapat dikonfigurasi per tenant.

### 2.1 Non-goals (v1)

- Marketplace/discovery lintas tenant (siswa mencari tenant lain) belum termasuk cakupan awal.
- Sistem akuntansi/pajak penuh (yang diperlukan hanya status dan catatan pembayaran operasional).
- Penggajian tutor otomatis (data pendukung dapat dicatat untuk fase berikutnya).
- Video conferencing native; sesi online memakai meeting link/provider eksternal.

### 2.2 Success metrics (contoh)

- Tenant dapat mengonfigurasi paket dan kebijakan tanpa bantuan engineering.
- Persentase sesi terjadwal tanpa konflik tutor/ruang/siswa.
- Tingkat penyelesaian booking (admin dan self-service).
- Tingkat pencatatan presensi per sesi.
- Penurunan koordinasi manual (WhatsApp/chat) untuk penjadwalan.

## 3. Personas & Roles

| Role | Deskripsi | Tanggung jawab utama |
|---|---|---|
| Platform Super Admin | Mengoperasikan platform SaaS | Onboarding tenant, paket platform, dukungan global, observability |
| Tenant Owner | Pemilik akun bisnis lembaga | Pengaturan tenant, harga/kebijakan, manajemen user |
| Tenant Admin / Academic Admin | Menjalankan operasional harian | Kelas, jadwal, booking, paket, pembayaran, laporan |
| Tutor | Mengajar sesi | Melihat jadwal, mengelola sesi, mencatat presensi, membagikan materi/link |
| Student | Peserta belajar | Melihat jadwal, booking (jika diaktifkan), menghadiri sesi, melihat sisa paket |
| Parent/Guardian | Orang tua/wali | Booking dan mengelola atas nama siswa, melihat jadwal/presensi/sisa paket |

**Prinsip permission**

- Semua data(scope) dibatasi per tenant, kecuali manajemen tenant di level platform.
- Satu user dapat memiliki beberapa role (misalnya admin + tutor) dalam satu tenant.
- Parent dapat ditautkan ke satu atau beberapa student; aksi dibatasi pada student yang tertaut.

## 4. Product Assumptions (Baseline)

### 4.1 Business Model Decisions

| Area | Keputusan |
|---|---|
| Operational Model | Hybrid: Regular dan Private |
| Learning Model | Offline, Online, Hybrid |
| Platform Model | SaaS Multi-Tenant |
| Scheduling | Fixed Schedule dan Flexible Booking |
| Package Model | Flexible |
| Pricing Model | Custom per Tenant |
| Booking Channel | Admin dan Student/Parent |
| Package Validity | Configurable per Package |
| Payment Policy | Configurable per Package |
| Cancellation Policy | Deadline-based |
| Package Activation | Configurable per Package |

### 4.2 Prinsip konfigurasi

- Tenant menetapkan default; paket dapat meng-override pada bagian yang ditentukan (validitas, aktivasi, pembayaran, pembatalan).
- Perubahan konfigurasi berlaku prospektif secara default; pembelian/sesi yang sudah ada menyimpan snapshot dari ketentuan kunci.
- Sistem memvalidasi konflik kebijakan (misalnya aktivasi “saat sesi pertama” memerlukan pencatatan sesi/kehadiran).

## 5. Learning Models

Sistem harus mendukung tiga metode pembelajaran.

### 5.1 Offline Learning

- **Kebutuhan:** lokasi fisik/classroom wajib ada.
- **Field sesi:** lokasi/cabang, ruangan, tutor, waktu mulai/selesai, kapasitas.
- **Presensi:** dicatat oleh tutor atau admin.
- **Aturan:** kapasitas dan ketersediaan ruangan ditegakkan (tingkat keketatan dapat dikonfigurasi).

### 5.2 Online Learning

- **Kebutuhan:** meeting link (atau referensi provider virtual).
- **Field sesi:** meeting link, provider (opsional), tutor, waktu mulai/selesai.
- **Presensi:** dicatat melalui sistem (oleh tutor/admin; opsi check-in siswa dapat diaktifkan).
- **Materi:** dapat didistribusikan secara digital per kelas atau per sesi.

### 5.3 Hybrid Learning

- **Kebutuhan:** mendukung lokasi fisik dan virtual dalam satu sesi.
- **Field sesi:** ruangan/lokasi + meeting link; mode peserta per siswa (offline/online).
- **Presensi:** dicatat per siswa, termasuk mode yang diikuti.
- **Alur tutor:** tutor mengelola kedua kelompok peserta dalam satu tampilan sesi.
- **Aturan:** kapasitas ruangan berlaku untuk peserta offline saja; kapasitas total dapat dikonfigurasi terpisah.

### 5.4 Aturan lintas metode

- Setiap kelas/sesi memiliki mode pembelajaran: `offline | online | hybrid`.
- Catatan presensi siswa menyimpan: status (`present/absent/late/excused`), mode (`offline/online` bila relevan), timestamp, dan pencatat.
- Mode dapat ditetapkan dari jadwal atau dipilih per booking/sesi (dapat dikonfigurasi per tenant).

## 6. Class Types

| Tipe | Deskripsi | Aturan kapasitas khas |
|---|---|---|
| Regular Class | Kelas dengan banyak siswa | Ditentukan tenant |
| Small Group | Kelompok belajar kecil | Ditentukan tenant |
| Private | Satu tutor untuk satu siswa | Kapasitas = 1 siswa |
| Semi Private | Satu tutor untuk beberapa siswa | Ditentukan tenant (kecil) |
| Intensive Class | Program intensif dengan jadwal khusus | Ditentukan tenant; dapat mencakup rentang tanggal |

**Aturan**

- Kapasitas kelas ditentukan oleh masing-masing lembaga (default per tipe dapat disediakan).
- Tipe kelas memengaruhi eligibility booking, kesesuaian paket, dan tampilan penjadwalan.
- Kelas dapat ditautkan ke subject/level/program (taksonomi yang ditentukan tenant).

## 7. Scheduling Models

### 7.1 Fixed Schedule

- Kelas memiliki jadwal rutin berdasarkan hari dan waktu tertentu (misalnya Senin/Rabu 16.00–17.30).
- Sistem membangkitkan sesi (instance) dengan horizon yang dapat dikonfigurasi (misalnya 4–12 minggu).
- Enrollment menautkan siswa ke kelas; sesi mewarisi daftar peserta.
- Perubahan jadwal berlaku untuk sesi mendatang (default), dengan opsi admin mengubah sesi tertentu.

### 7.2 Flexible Booking

- Jadwal dibuat berdasarkan permintaan siswa/admin dengan mempertimbangkan ketersediaan tutor, siswa, dan ruangan.
- Dapat berupa booking sekali jalan atau berulang (recurring request).
- Konfirmasi dapat otomatis atau menunggu persetujuan admin/tutor (default v1: **pending persetujuan admin**, dapat diubah tenant).
- System melakukan pengecekan ulang saat konfirmasi untuk menghindari race condition.

### 7.3 Availability & conflict rules

- Sumber konflik: tutor double-booking, ruangan double-booking, siswa double-booking, di luar jam kerja, buffer time.
- Buffer time sebelum/sesudah sesi dapat dikonfigurasi per tenant/tutor.
- Timezone: tenant memiliki timezone default; sesi online ditampilkan konsisten dalam timezone tenant/user (disimpan dalam UTC + konteks timezone tenant).
- Reschedule membuat audit trail dan menjalankan ulang pengecekan konflik.

## 8. Packages, Pricing, Validity, Activation, Payment

### 8.1 Package model (Flexible)

Paket mendefinisikan apa yang dapat dikonsumsi siswa. Contoh:

- Paket jumlah sesi (misalnya 8 sesi).
- Paket berbasis jam (misalnya 10 jam).
- Paket periode/unlimited (misalnya unlimited 1 bulan) — opsional jika dibutuhkan.
- Bundle program (sekumpulan kelas/sesi tertentu).

**Field paket (usulan)**

- Nama, deskripsi, eligibility tipe kelas/mode/subject/level.
- Tipe kuota (sesi/jam/periode) dan jumlah kuota.
- Harga (custom per tenant; dapat berbeda per paket).
- Aturan validitas (configurable).
- Aturan aktivasi (configurable).
- Kebijakan pembayaran (configurable).
- Override kebijakan pembatalan (opsional).
- Eligibility kanal booking (admin/self-service).
- Status (aktif/nonaktif).

### 8.2 Pricing (Custom per Tenant)

- Setiap tenant menentukan paket dan harga sendiri.
- Tidak ada daftar harga global wajib; platform dapat menyediakan template.
- Snapshot harga disimpan pada order/pembelian untuk audit.

### 8.3 Package Validity (Configurable per Package)

Opsi yang didukung:

- Berlaku N hari/minggu/bulan sejak **tanggal pembelian**.
- Berlaku N hari/minggu/bulan sejak **tanggal aktivasi**.
- Berlaku dalam rentang tanggal tertentu.
- Tanpa kedaluwarsa (jika diizinkan tenant).

**Aturan**

- Sistem menampilkan tanggal kedaluwarsa dan sisa kuota.
- Paket kedaluwarsa tidak dapat dipakai untuk booking baru kecuali ada override admin (diaudit).

### 8.4 Package Activation (Configurable per Package)

Opsi yang didukung:

- Aktif saat pembelian/konfirmasi pembayaran.
- Aktif saat sesi pertama yang **di hadiri** (default v1 untuk opsi ini).
- Aktif manual oleh admin.
- Aktif pada tanggal mulai tertentu.

**Aturan**

- Hitung mundur validitas dimulai sesuai aturan aktivasi.
- Event aktivasi dicatat (aktor/waktu/pemicu).

### 8.5 Payment Policy (Configurable per Package)

Opsi yang didukung:

- Bayar sebelum booking/kehadiran (prepaid).
- Bayar saat pembelian (order harus lunas untuk aktif/pakai, tergantung aturan).
- Bayar kemudian / invoice (postpaid, dikendalikan admin).
- Pembayaran sebagian / deposit (opsional, dapat dikonfigurasi).

**Default v1:** pencatatan pembayaran manual (cash/transfer) + status gating; desain siap untuk payment gateway.

**Aturan**

- Penggunaan paket dapat dibatasi oleh status pembayaran sesuai kebijakan.
- Admin dapat mencatat pembayaran manual dengan referensi.
- Catatan pembayaran memuat jumlah, metode, status, waktu, dan pencatat.

## 9. Booking & Enrollment

### 9.1 Kanal booking

- **Admin booking:** admin membuat/menautkan sesi dan enrollment.
- **Student/Parent booking:** self-service untuk kelas/paket yang eligible.

### 9.2 Alur booking (flexible)

1. User memilih student (diri sendiri atau anak yang tertaut), subject/tipe kelas/tutor (sebagaimana berlaku).
2. Sistem menampilkan slot tersedia berdasarkan ketersediaan tutor/ruangan/siswa dan eligibility paket.
3. User mengirim permintaan booking.
4. Sistem memvalidasi: sisa paket, validitas, kebijakan pembayaran, konflik, serta aturan lead-time/pembatalan.
5. Booking dikonfirmasi otomatis atau berstatus pending approval (pengaturan tenant; default v1: pending).
6. Sesi dibuat/ditautkan; notifikasi dikirim.

### 9.3 Alur enrollment (fixed schedule)

1. Admin/student memilih kelas.
2. Sistem memvalidasi kapasitas, tabrakan jadwal, eligibility paket/pembayaran.
3. Student di-enroll ke kelas; sesi mendatang diasosiasikan.
4. Sistem dapat menangani waitlist saat penuh (opsional, dapat dikonfigurasi per tenant).

## 10. Attendance / Presensi

- Presensi dicatat per sesi per siswa.
- Status yang didukung: hadir, tidak hadir, terlambat, izin (tenant dapat menyederhanakan).
- Untuk sesi hybrid, dicatat mode yang diikuti (offline/online).
- Offline: tutor atau admin mencatat presensi.
- Online: presensi dicatat melalui sistem (tutor/admin; opsi check-in siswa dapat diaktifkan).
- Konsumsi kuota mengikuti kebijakan (default v1: **potong saat presensi hadir**; late cancel/no-show dipotong sesuai kebijakan; tutor no-show tidak memotong kredit siswa).

## 11. Cancellation, Reschedule, No-show (Deadline-based)

**Baseline:** kebijakan pembatalan berbasis deadline.

### 11.1 Konfigurasi kebijakan (per tenant/paket)

- Deadline pembatalan (misalnya 6/12/24 jam sebelum sesi mulai; default v1: **12 jam**).
- Hasil late-cancel: kredit dipotong penuh / sebagian / hangus.
- Hasil no-show: dipotong / hangus / tinjauan admin.
- Deadline dan batas reschedule (misalnya maksimal 1 kali per sesi).
- Siapa yang dapat membatalkan/menjadwalkan ulang: admin, tutor, student/parent.

### 11.2 Aturan

- Pembatalan tepat waktu: sesi dilepas; kredit dikembalikan sesuai kebijakan.
- Late cancel/no-show: terapkan potongan/penalti sesuai konfigurasi.
- Override admin diperbolehkan dengan alasan dan audit log.
- Notifikasi dikirim saat cancel/reschedule.
- Reschedule melewati deadline mengikuti kebijakan pembatalan kecuali diizinkan secara eksplisit.

## 12. Materials & Online Session Management

- Tutor/admin dapat melampirkan materi ke kelas atau sesi (file/link).
- Sesi online menyimpan meeting link dan instruksi bergabung.
- Akses materi/link dibatasi pada peserta yang ter-enroll/booking dan staf tenant.
- Pada sesi hybrid, materi yang sama tersedia untuk kedua kelompok peserta.

## 13. Notifications (minimum)

- Booking dikonfirmasi / pending / ditolak.
- Pengingat sesi (waktu dapat dikonfigurasi).
- Perubahan jadwal / reschedule / pembatalan.
- Peringatan sisa paket rendah / kedaluwarsa.
- Pembayaran diterima / pending (sebagaimana berlaku).
- Kanal: in-app wajib; email/WhatsApp/push sebagai extended integration.

## 14. Reporting & Administration

Laporan/dashboard minimum per tenant:

- Sesi per hari/minggu/tutor/kelas/mode.
- Ringkasan presensi (per siswa/kelas/tutor).
- Utilisasi paket (sisa, kedaluwarsa, segera kedaluwarsa).
- Tingkat booking/cancel/no-show.
- Ringkasan status order/pembayaran.

Platform admin:

- Manajemen tenant, status, paket/platform limit (jika berlaku), alat audit/support.

Format laporan v1: dashboard + ekspor CSV.

## 15. Key User Stories

### Tenant setup

- Sebagai Tenant Owner, saya ingin mengonfigurasi tipe kelas, lokasi/ruangan, dan kebijakan agar sistem sesuai aturan bisnis saya.
- Sebagai Tenant Owner, saya ingin membuat paket dengan harga/validitas/aktivasi/pembayaran berbeda agar dapat menjual berbagai penawaran.

### Fixed schedule

- Sebagai Admin, saya ingin membuat kelas reguler dengan jadwal berulang agar sesi dibangkitkan otomatis.
- Sebagai Admin, saya ingin men-enroll siswa ke kelas tetap agar mereka diharapkan hadir di semua sesi mendatang.

### Flexible booking

- Sebagai Parent, saya ingin booking sesi private untuk anak saya berdasarkan ketersediaan tutor agar mendapat waktu yang sesuai.
- Sebagai Admin, saya ingin membuat booking atas nama siswa agar dapat melayani permintaan lewat telepon/offline.

### Learning delivery

- Sebagai Tutor, saya ingin melihat satu tampilan sesi hybrid agar dapat mengelola peserta offline dan online bersamaan.
- Sebagai Tutor, saya ingin mencatat presensi per siswa (dan mode untuk hybrid) agar catatan akurat.

### Packages & policy

- Sebagai Student/Parent, saya ingin melihat sisa paket dan tanggal kedaluwarsa agar tahu kapan harus memperpanjang.
- Sebagai Admin, saya ingin sistem menegakkan pembatalan berbasis deadline agar kredit diproses konsisten.
- Sebagai Admin, saya ingin dapat melakukan override kebijakan dalam kasus khusus dengan alasan agar operasional tetap fleksibel tetapi diaudit.

## 16. Edge Cases & Business Rules

- **Tenant isolation:** user/data/konfigurasi tidak boleh bocor antar-tenant.
- **Timezone/DST:** jadwal berulang harus konsisten terhadap timezone; simpan UTC + konteks timezone tenant.
- **Conflict checks:** validasi ulang saat konfirmasi, bukan hanya saat pencarian.
- **Capacity (hybrid):** kapasitas ruangan offline dan kapasitas online/total ditegakkan terpisah.
- **Package depletion:** jika kuota tidak cukup saat konfirmasi, blokir atau minta top-up/override admin.
- **Expiry during series:** enrollment kelas tetap harus memberi peringatan/blokir jika paket kedaluwarsa sebelum sesi mendatang.
- **Activation ambiguity:** “sesi pertama” harus didefinisikan sebagai sesi yang *dihadiri* (default v1), bukan sekadar terjadwal/booking.
- **Payment gating:** jika kebijakan mewajibkan prepaid, booking tetap pending sampai pembayaran dikonfirmasi.
- **Late cancel vs reschedule:** reschedule setelah deadline mengikuti kebijakan pembatalan kecuali diizinkan eksplisit.
- **No-show:** bedakan student no-show vs tutor no-show; tutor no-show tidak memotong kredit siswa secara default.
- **Tutor/room change:** perubahan tutor/ruangan memicu pengecekan konflik ulang dan notifikasi.
- **Self-service permissions:** student/parent hanya bertindak untuk student yang tertaut dan paket/kelas yang eligible.
- **Auditability:** override kebijakan, edit presensi/pembayaran manual, dan pembatalan memerlukan aktor + waktu + alasan.

## 17. Functional Modules (untuk perencanaan implementasi)

1. **Tenant & identity:** onboarding tenant, user, role, tautan parent-student.
2. **Master data:** subject, level, lokasi, ruangan, profil/keahlian tutor.
3. **Class & program management:** tipe kelas, kapasitas, mode, roster.
4. **Scheduling & calendar:** recurrences jadwal tetap, availability, booking, conflict engine.
5. **Session management:** lifecycle sesi, location/meeting link, materi.
6. **Package & pricing:** definisi paket, harga, kuota.
7. **Orders & payments:** pembelian, catatan/status pembayaran, gating.
8. **Attendance & consumption:** presensi, aturan potong/kembalikan kredit.
9. **Notifications:** template, trigger, delivery log.
10. **Reports & audit:** laporan operasional, audit trail.

## 18. Keputusan v1 (default yang dipakai)

| Topik | Keputusan v1 |
|---|---|
| Self-booking | Pending persetujuan admin (dapat diubah tenant menjadi auto-confirm) |
| Potong kredit | Saat presensi hadir; late cancel/no-show sesuai kebijakan; tutor no-show tidak memotong |
| Aktivasi “sesi pertama” | Sesi pertama yang dihadiri |
| Scope paket | Dapat dikonfigurasi: dibatasi per tipe kelas/subject/mode atau umum |
| Pembayaran | Catatan manual + status gating; desain siap gateway |
| Enrollment jadwal tetap | Eligibility dicek saat enrollment dan diulang per sesi |
| Waitlist | Didukung, opsional per tenant |
| Deadline pembatalan | Dalam jam (default 12 jam); override admin wajib alasan |
| Mode hybrid | Siswa dapat memilih offline/online per sesi, dapat diubah sampai deadline |
| Laporan | Dashboard + ekspor CSV |

## 19. Open Questions (untuk dikonfirmasi sebelum build lanjutan)

1. Apakah self-booking perlu auto-confirm untuk paket tertentu?
2. Apakah kredit dipotong saat booking, saat presensi, atau saat sesi selesai? Bagaimana no-show diperlakukan detailnya?
3. Untuk aktivasi “saat sesi pertama”, apakah yang dimaksud terjadwal, dihadiri, atau check-in?
4. Apakah satu paket dapat dipakai lintas tipe kelas/subject, atau dibatasi?
5. Apakah pembayaran v1 hanya manual, gateway, atau keduanya?
6. Apakah kelas jadwal tetap wajib purchase paket dulu, atau enrollment dan pembayaran dapat dipisah?
7. Apakah waitlist diperlukan untuk kelas reguler yang penuh di v1?
8. Berapa satuan minimum deadline pembatalan (jam/hari), dan siapa yang dapat override?
9. Untuk hybrid, bolehkah siswa berganti mode per sesi dan sampai kapan?
10. Format laporan/ekspor apa yang diperlukan (CSV/PDF/dashboard saja)?

---

_Dokumen ini merupakan expand dari Business Model & Product Assumptions bagian 2.1–2.4. Perubahan konfigurasi bersifat prospektif dan ketentuan kunci disnapshot pada order/sesi yang sudah ada._
