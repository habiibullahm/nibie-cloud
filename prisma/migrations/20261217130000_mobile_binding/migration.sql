-- Persistent owner binding for Mobile & Web Access. Written only after the first-party owner
-- verification confirms a verified Nous session; cleared on disable or client change.
ALTER TABLE "MobileAccess"
    ADD COLUMN "verifiedSubjectHash" TEXT,
    ADD COLUMN "verifiedByUserId" UUID,
    ADD COLUMN "verifiedAt" TIMESTAMPTZ(3),
    ADD COLUMN "verifiedRevision" INTEGER;
