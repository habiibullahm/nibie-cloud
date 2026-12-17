-- Mobile & Web Access: one row per instance whose Hermes Webapp is (or was) published. No data is written here.
-- CreateEnum
CREATE TYPE "MobileAccessStatus" AS ENUM ('DISABLED', 'AUTH_REQUIRED', 'PROVISIONING', 'READY', 'ERROR');

-- CreateTable
CREATE TABLE "MobileAccess" (
    "instanceId" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "hostname" TEXT NOT NULL,
    "hostPort" INTEGER NOT NULL,
    "oauthClientId" TEXT,
    "status" "MobileAccessStatus" NOT NULL DEFAULT 'AUTH_REQUIRED',
    "statusReason" TEXT,
    "targetRevision" INTEGER NOT NULL DEFAULT 0,
    "provisioningAt" TIMESTAMPTZ(3),
    "readyAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "MobileAccess_pkey" PRIMARY KEY ("instanceId")
);

-- CreateIndex
CREATE UNIQUE INDEX "MobileAccess_hostname_key" ON "MobileAccess"("hostname");

-- CreateIndex
CREATE UNIQUE INDEX "MobileAccess_hostPort_key" ON "MobileAccess"("hostPort");

-- CreateIndex
CREATE INDEX "MobileAccess_tenantId_idx" ON "MobileAccess"("tenantId");

-- AddForeignKey
ALTER TABLE "MobileAccess" ADD CONSTRAINT "MobileAccess_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "Instance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Same as the other tables added since the waiting list: only the backend role reads or writes it.
ALTER TABLE "MobileAccess" ENABLE ROW LEVEL SECURITY;
