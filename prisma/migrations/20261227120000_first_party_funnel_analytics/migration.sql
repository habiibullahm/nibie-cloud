ALTER TABLE "User" ADD COLUMN "utmSource" TEXT,
ADD COLUMN "utmMedium" TEXT,
ADD COLUMN "utmCampaign" TEXT;

ALTER TABLE "Instance" ADD COLUMN "firstSessionAt" TIMESTAMPTZ(3),
ADD COLUMN "lastSessionAt" TIMESTAMPTZ(3);

CREATE INDEX "User_createdAt_idx" ON "User"("createdAt");
CREATE INDEX "User_utmSource_idx" ON "User"("utmSource");
