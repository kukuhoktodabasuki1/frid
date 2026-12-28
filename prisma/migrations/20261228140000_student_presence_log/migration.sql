-- CreateTable
CREATE TABLE "StudentPresenceLog" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "scannedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source" TEXT NOT NULL DEFAULT 'kiosk',
    "sessionId" TEXT,
    "uid" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentPresenceLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StudentPresenceLog_tenantId_studentId_scannedAt_idx" ON "StudentPresenceLog"("tenantId", "studentId", "scannedAt");

-- CreateIndex
CREATE INDEX "StudentPresenceLog_tenantId_scannedAt_idx" ON "StudentPresenceLog"("tenantId", "scannedAt");

-- AddForeignKey
ALTER TABLE "StudentPresenceLog" ADD CONSTRAINT "StudentPresenceLog_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentPresenceLog" ADD CONSTRAINT "StudentPresenceLog_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
