ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "billing_email" varchar(254);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "address" varchar(300);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "zip_code" varchar(32);
