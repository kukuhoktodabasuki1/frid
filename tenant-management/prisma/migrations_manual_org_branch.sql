-- Manual SQL migration additions (Prisma cannot express partial unique/exclusion constraints directly)
-- Apply after prisma migrate generates the base tables.

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Only one ACTIVE academic year per organization
CREATE UNIQUE INDEX IF NOT EXISTS uq_academic_year_one_active_per_org
  ON academic_years (organization_id)
  WHERE status = 'ACTIVE';

-- Prevent duplicate ACTIVE staff assignment for same branch/user/role
CREATE UNIQUE INDEX IF NOT EXISTS uq_branch_staff_active_assignment
  ON branch_staff_assignments (branch_id, user_id, role)
  WHERE status = 'ACTIVE';

-- Prevent overlapping ACTIVE schedules for the same classroom
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE c.conname = 'classroom_schedule_no_overlap'
      AND n.nspname = current_schema()
  ) THEN
    ALTER TABLE classroom_schedules
      ADD CONSTRAINT classroom_schedule_no_overlap
      EXCLUDE USING gist (
        classroom_id WITH =,
        tstzrange(start_at, end_at, '[)') WITH &&
      ) WHERE (status = 'ACTIVE');
  END IF;
END $$;
