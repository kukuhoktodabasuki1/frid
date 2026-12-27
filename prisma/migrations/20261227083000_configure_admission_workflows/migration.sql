-- Rebuild AdmissionLead with full workflow columns and assignedTo FK (SQLite cannot ADD CONSTRAINT).
DROP TABLE IF EXISTS "AdmissionEvent";
DROP TABLE IF EXISTS "AdmissionLead";
DROP TABLE IF EXISTS "TenantWorkflowConfig";

CREATE TABLE "AdmissionLead" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT,
    "code" TEXT,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "school" TEXT,
    "level" TEXT,
    "source" TEXT,
    "sourceDetail" TEXT,
    "status" TEXT NOT NULL DEFAULT 'new',
    "applicationStatus" TEXT NOT NULL DEFAULT 'draft',
    "registrationStatus" TEXT NOT NULL DEFAULT 'pending',
    "assignedToId" TEXT,
    "followUpAt" DATETIME,
    "trialAt" DATETIME,
    "decisionNote" TEXT,
    "registeredAt" DATETIME,
    "notes" TEXT,
    "convertedStudentId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "AdmissionLead_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AdmissionLead_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "AdmissionLead_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "AdmissionLead_convertedStudentId_fkey" FOREIGN KEY ("convertedStudentId") REFERENCES "Student" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "AdmissionLead_tenantId_code_key" ON "AdmissionLead"("tenantId", "code");
CREATE INDEX "AdmissionLead_tenantId_status_idx" ON "AdmissionLead"("tenantId", "status");
CREATE INDEX "AdmissionLead_tenantId_createdAt_idx" ON "AdmissionLead"("tenantId", "createdAt");

CREATE TABLE "AdmissionEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "fromStatus" TEXT,
    "toStatus" TEXT NOT NULL,
    "note" TEXT,
    "actorId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AdmissionEvent_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AdmissionEvent_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "AdmissionLead" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AdmissionEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "AdmissionEvent_tenantId_leadId_createdAt_idx" ON "AdmissionEvent"("tenantId", "leadId", "createdAt");

CREATE TABLE "TenantWorkflowConfig" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "leadStages" TEXT NOT NULL,
    "admissionStages" TEXT NOT NULL,
    "registrationStages" TEXT NOT NULL,
    "requireApproval" BOOLEAN NOT NULL DEFAULT true,
    "autoCreateStudentOnEnroll" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "TenantWorkflowConfig_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "TenantWorkflowConfig_tenantId_key" ON "TenantWorkflowConfig"("tenantId");
