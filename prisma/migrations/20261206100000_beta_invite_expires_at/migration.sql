ALTER TABLE "BetaInvite" ADD COLUMN "expiresAt" TIMESTAMPTZ(3);

CREATE INDEX "BetaInvite_expiresAt_idx" ON "BetaInvite"("expiresAt");
