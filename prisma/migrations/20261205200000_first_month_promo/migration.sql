-- First month promo: the plan's price for a tenant's first paid hosting month (null: no promo) and a flag on the
-- payment that used it. No price is set here; the owner sets it by SQL like every other price.
ALTER TABLE "Plan" ADD COLUMN "firstMonthPriceIdr" INTEGER;
ALTER TABLE "Plan" ADD CONSTRAINT "Plan_firstMonthPriceIdr_min" CHECK ("firstMonthPriceIdr" IS NULL OR "firstMonthPriceIdr" >= 1000);

ALTER TABLE "Payment" ADD COLUMN "firstMonth" BOOLEAN NOT NULL DEFAULT false;
