-- AlterTable
ALTER TABLE "AdmissionLead" ADD COLUMN "code" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Student_tenantId_code_key" ON "Student"("tenantId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "AdmissionLead_tenantId_code_key" ON "AdmissionLead"("tenantId", "code");
