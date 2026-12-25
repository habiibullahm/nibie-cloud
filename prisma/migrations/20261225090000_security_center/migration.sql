-- CreateEnum
CREATE TYPE "AdminKeyScope" AS ENUM ('FULL', 'READ', 'SECURITY_INGEST');

-- CreateEnum
CREATE TYPE "SecuritySource" AS ENUM ('SCAN', 'AUDIT');

-- AlterTable
ALTER TABLE "AdminApiKey" ADD COLUMN     "scope" "AdminKeyScope" NOT NULL DEFAULT 'FULL';

-- CreateTable
CREATE TABLE "SecurityScan" (
    "id" UUID NOT NULL,
    "digest" TEXT NOT NULL,
    "source" "SecuritySource" NOT NULL,
    "product" TEXT NOT NULL,
    "profile" TEXT,
    "observedAt" TIMESTAMPTZ(3) NOT NULL,
    "receivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "durationMs" INTEGER,
    "policyVersion" TEXT,
    "commit" TEXT,
    "passed" BOOLEAN NOT NULL,
    "complete" BOOLEAN NOT NULL,
    "controls" JSONB NOT NULL,
    "newIds" TEXT[],
    "regressedIds" TEXT[],
    "resolvedIds" TEXT[],

    CONSTRAINT "SecurityScan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecurityFinding" (
    "id" UUID NOT NULL,
    "source" "SecuritySource" NOT NULL,
    "product" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "control" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "confidence" TEXT,
    "location" TEXT,
    "evidence" TEXT NOT NULL,
    "remediation" TEXT,
    "firstSeenAt" TIMESTAMPTZ(3) NOT NULL,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL,
    "resolvedAt" TIMESTAMPTZ(3),
    "regressedAt" TIMESTAMPTZ(3),
    "acceptedUntil" TIMESTAMPTZ(3),
    "acceptedReason" TEXT,
    "acceptedBy" TEXT,

    CONSTRAINT "SecurityFinding_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SecurityScan_digest_key" ON "SecurityScan"("digest");

-- CreateIndex
CREATE INDEX "SecurityScan_product_observedAt_idx" ON "SecurityScan"("product", "observedAt");

-- CreateIndex
CREATE INDEX "SecurityFinding_resolvedAt_idx" ON "SecurityFinding"("resolvedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SecurityFinding_product_externalId_key" ON "SecurityFinding"("product", "externalId");


-- Row level security: these rows describe weaknesses of the company's own systems. The backend connects as the table owner
-- (which bypasses RLS); no policy is defined, so any other role, including Supabase's anon and authenticated roles through
-- the Data API, sees nothing.
ALTER TABLE "SecurityScan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SecurityFinding" ENABLE ROW LEVEL SECURITY;
