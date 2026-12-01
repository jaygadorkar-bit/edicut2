ALTER TABLE "customer_subscriptions"
  ADD COLUMN IF NOT EXISTS "manual_payment_url" varchar(2048),
  ADD COLUMN IF NOT EXISTS "manual_payment_link_updated_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "manual_payment_email_sent_at" timestamp with time zone;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'customer_subscriptions_manual_payment_url_check'
  ) THEN
    ALTER TABLE "customer_subscriptions"
      ADD CONSTRAINT "customer_subscriptions_manual_payment_url_check"
      CHECK ("manual_payment_url" IS NULL OR ("payment_provider" IS NULL AND "manual_payment_url" ~* '^https://'));
  END IF;
END $$;
