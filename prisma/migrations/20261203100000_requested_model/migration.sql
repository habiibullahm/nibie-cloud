-- Model chosen on the Deploy page; null keeps NIBIEROUTER_DEFAULT_MODEL.
ALTER TABLE "Instance" ADD COLUMN "requestedModel" TEXT;
ALTER TABLE "Subscription" ADD COLUMN "intendedModel" TEXT;
