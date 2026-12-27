# Tenant Management (NestJS + PostgreSQL + Prisma)

Kerangka implementasi backend untuk modul **Tenant Management** sesuai rencana: registration, profile, activation/suspension/deactivation, subscription, usage monitoring, tenant configuration, plus audit log, idempotency, dan event hooks.

## Stack
- Node.js + NestJS
- PostgreSQL
- Prisma ORM
- BullMQ + Redis (event/job hooks)

## Cakupan modul
- `tenants`: register, profile, activate/reactivate, suspend, deactivate, status history
- `subscriptions`: plans, upsert/upgrade/downgrade/cancel/renew (dengan guard limit downgrade)
- `tenant-config`: get/patch (atomik, validasi registry, masking/enkripsi secret), history
- `usage`: summary, history, alerts, export (async job stub), internal ingest (idempotent)
- `organization`: organization profile (name/logo/address/contact/business info/default timezone & hours/settings) + branding
- `branches`: cabang (create/list/get/update/status/operating hours), staff assignment; guard **minimal 1 branch ACTIVE** (last active branch tidak bisa di-deactivate/close) + `BranchScopeGuard`
- `classrooms`: profile/kapasitas/lokasi/status + schedule/availability (validasi overlap `ACTIVE` dan exclusion constraint DB)
- `org-config`: academic year/period, holiday calendar, kebijakan bisnis (+history), default timezone & operating hours
- `audit`: append-only audit log service + endpoint query
- `idempotency`: header `Idempotency-Key` untuk aksi POST/PUT state-change
- `events`: domain events + BullMQ listeners/processor (stub integrasi notif/session/provisioning)

## Struktur utama
```text
src/
  common/ (decorators, guards, filters)
  prisma/
  modules/
    audit/
    events/
    idempotency/
    tenants/
    subscriptions/
    tenant-config/
    usage/
    organization/
    branches/
    classrooms/
    org-config/
prisma/schema.prisma
prisma/migrations/                      # full-schema + manual constraint SQL
```

## Setup
1. Install dependency:
   ```bash
   npm install
   ```
2. Salin env:
   ```bash
   cp .env.example .env
   ```
   (Windows PowerShell: `Copy-Item .env.example .env`)
3. Isi `DATABASE_URL`, `CONFIG_ENCRYPTION_KEY_BASE64` (32-byte base64), `INTERNAL_SERVICE_TOKEN`, Redis env.
4. Generate Prisma client & migrasi:
   ```bash
   npm run prisma:generate
   npm run prisma:migrate:deploy
   ```
   Migration `20260526120000_org_branch_management` sudah menggabungkan base schema + SQL constraint manual (partial unique & exclusion). Untuk dev/schema baru, `npm run prisma:migrate -- --name <nama>` juga dapat digunakan.
5. Jalankan:
   ```bash
   npm run start:dev
   ```

API base: `http://localhost:3000/api/v1`

## Endpoint utama
- `POST /tenants` (register)
- `GET /tenants`, `GET /tenants/:id`, `PATCH /tenants/:id`
- `POST /tenants/:id/activate|suspend|deactivate`
- `GET /tenants/:id/status-history`
- `GET /subscription-plans`
- `GET/PUT /tenants/:tenantId/subscription`
- `POST /tenants/:tenantId/subscription/upgrade|downgrade|cancel|renew`
- `GET/PATCH /tenants/:tenantId/config`, `GET /tenants/:tenantId/config/history`
- `GET /tenants/:tenantId/usage/summary`, `GET /tenants/:tenantId/usage`, `GET /tenants/:tenantId/usage/alerts`
- `POST /tenants/:tenantId/usage/export` (202, async stub)
- `POST /internal/tenants/:tenantId/usage/ingest` (service-token)
- `GET /tenants/:tenantId/audit-logs`

### Organization & Branch Management
- `POST/GET/PATCH /tenants/:tenantId/organization`, `PUT /tenants/:tenantId/organization/branding`
- `GET/POST /tenants/:tenantId/branches`, `GET/PATCH /tenants/:tenantId/branches/:branchId`, `PATCH .../:branchId/status`, `PUT .../:branchId/operating-hours`
- `GET/POST /tenants/:tenantId/branches/:branchId/staff-assignments`, `PATCH .../staff-assignments/:assignmentId/end`
- `GET/POST /tenants/:tenantId/branches/:branchId/classrooms`, `GET/PATCH .../classrooms/:classroomId`, `PATCH .../classrooms/:classroomId/status`
- `GET/POST .../classrooms/:classroomId/schedules`, `PATCH .../schedules/:scheduleId`, `PATCH .../schedules/:scheduleId/cancel`
- `GET/POST /tenants/:tenantId/academic-years`, `PATCH .../academic-years/:yearId/status`, `POST .../academic-years/:yearId/periods`, `PATCH .../academic-years/:yearId/periods/:periodId/status`
- `GET/POST /tenants/:tenantId/holidays`, `PATCH/DELETE .../holidays/:holidayId`
- `GET /tenants/:tenantId/policies`, `PUT .../policies/:key`
- `PUT /tenants/:tenantId/organization/default-timezone`, `PUT /tenants/:tenantId/organization/default-operating-hours`

## Auth (sudah di-wire, minimal)
- Endpoint tenant/subscription/config/usage/audit/organization/branch/classroom/org-config diproteksi `JwtAuthGuard + RolesGuard + TenantScopeGuard`; route yang terikat branch memakai tambahan `BranchScopeGuard` untuk `BRANCH_ADMIN`.
- Guard JWT minimal (HS256, tanpa dependency auth eksternal) membaca `Authorization: Bearer <jwt>`.
- Payload yang diharapkan: `{ "sub": "<uuid>", "role": "SUPER_ADMIN|BILLING_ADMIN|TENANT_ADMIN|SALES_OPS|ORG_ADMIN|BRANCH_ADMIN|SYSTEM", "tenantId": "<uuid-optional>", "branchId": "<uuid-optional>" }`. `sub` harus UUID karena kolom audit/created_by bertipe `@db.Uuid`.
- Env: set `JWT_SECRET`. Untuk dev lokal saja bisa `AUTH_DISABLED=true` (akan inject user SUPER_ADMIN default).
- Endpoint internal ingest tetap pakai `x-service-token` (`ServiceTokenGuard`), bukan JWT user.

## Seed subscription plans
Setelah DB siap:
```bash
npm run prisma:seed
```
Seed membuat 3 plan default: `basic-monthly`, `pro-monthly`, `enterprise-monthly`.

## Catatan penting (sebelum production)
- Ganti `JwtAuthGuard` minimal ini dengan JWT/SSO resmi (Passport/JWT + JWKS/issuer validation) sesuai kebutuhan produksi.
- **Idempotency-Key** wajib untuk aksi state-change (activate/suspend/deactivate/subscription/export). Simpan dan replay response ditangani via tabel `idempotency_keys`.
- **Audit log** bersifat append-only secara aplikasi. Disarankan tambah SQL migration untuk revoke `UPDATE/DELETE` pada tabel audit/history.
- **Side effects** (notif, revoke session/token, provisioning, export file, entitlement sync) masih TODO/stub di event processor.
- **Config secret** dienkripsi (AES-256-GCM) dan selalu dimask di response/history/audit.
- **Downgrade** diblokir jika usage aktual melebihi limit plan baru (`409`).

## Quick test (manual, contoh)
```bash
# create tenant (butuh planId yang sudah ada di DB)
curl -X POST http://localhost:3000/api/v1/tenants \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: reg-001" \
  -d '{"code":"acme","name":"Acme Inc","primaryAdmin":{"name":"Admin","email":"admin@acme.test"},"planId":"<PLAN_UUID>"}'
```

## Langkah lanjut yang disarankan
- Tambah `JwtAuthGuard` + strategi auth.
- Tambah seed `subscription_plans`.
- Tambah test (state machine, idempotency, downgrade guard, config masking).
- Ganti event in-process dengan transactional outbox untuk reliabilitas produksi.
