-- Free trial: a free instance ends `trialEndsAt` (data kept FREE_RETENTION_DAYS longer). No data is written here:
-- existing free instances get their end date from scripts/set-free-trial-end.ts.
-- AlterTable
ALTER TABLE "Instance" ADD COLUMN "trialEndsAt" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN "freeTrialUsedAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "TrialNotice" (
    "id" UUID NOT NULL,
    "instanceId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "sentAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrialNotice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TrialNotice_instanceId_kind_key" ON "TrialNotice"("instanceId", "kind");

-- AddForeignKey
ALTER TABLE "TrialNotice" ADD CONSTRAINT "TrialNotice_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "Instance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Same as the other tables added since the waiting list: only the backend role reads or writes it.
ALTER TABLE "TrialNotice" ENABLE ROW LEVEL SECURITY;
