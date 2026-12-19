-- Managed Hermes image upgrades: new transitional instance status and upgrade tracking.
ALTER TYPE "InstanceStatus" ADD VALUE IF NOT EXISTS 'UPGRADING';

CREATE TYPE "ImageUpgradeStatus" AS ENUM (
  'PENDING',
  'BACKING_UP',
  'UPGRADING',
  'VERIFYING',
  'COMPLETED',
  'FAILED',
  'ROLLING_BACK',
  'ROLLED_BACK',
  'ROLLBACK_FAILED'
);

CREATE TABLE "ImageUpgrade" (
  "id" UUID NOT NULL,
  "instanceId" UUID NOT NULL,
  "tenantId" UUID NOT NULL,
  "fromImage" TEXT NOT NULL,
  "toImage" TEXT NOT NULL,
  "fromStatus" "InstanceStatus" NOT NULL,
  "status" "ImageUpgradeStatus" NOT NULL DEFAULT 'PENDING',
  "backupRef" TEXT,
  "backupVerifiedAt" TIMESTAMP(3),
  "backupPrunedAt" TIMESTAMP(3),
  "requestedByEmail" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "errorCode" TEXT,
  "errorMessage" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "rolledBackAt" TIMESTAMP(3),
  CONSTRAINT "ImageUpgrade_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ImageUpgrade_instanceId_createdAt_idx" ON "ImageUpgrade"("instanceId", "createdAt");
CREATE INDEX "ImageUpgrade_status_idx" ON "ImageUpgrade"("status");
CREATE INDEX "ImageUpgrade_tenantId_idx" ON "ImageUpgrade"("tenantId");
-- One active upgrade per instance: duplicate requests and concurrent operators cannot start a second one.
CREATE UNIQUE INDEX "ImageUpgrade_one_active_per_instance"
  ON "ImageUpgrade"("instanceId")
  WHERE "status" IN ('PENDING', 'BACKING_UP', 'UPGRADING', 'VERIFYING', 'ROLLING_BACK');

ALTER TABLE "ImageUpgrade"
  ADD CONSTRAINT "ImageUpgrade_instanceId_fkey"
  FOREIGN KEY ("instanceId") REFERENCES "Instance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ImageUpgrade" ENABLE ROW LEVEL SECURITY;
