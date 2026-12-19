CREATE TABLE "EmailTemplate" (
  "kind" TEXT PRIMARY KEY,
  "subject" TEXT NOT NULL,
  "html" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
ALTER TABLE "EmailTemplate" ENABLE ROW LEVEL SECURITY;
