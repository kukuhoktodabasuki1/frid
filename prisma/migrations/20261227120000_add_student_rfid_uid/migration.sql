-- AlterTable
ALTER TABLE "Student" ADD COLUMN "rfidUid" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Student_tenantId_rfidUid_key" ON "Student"("tenantId", "rfidUid");
