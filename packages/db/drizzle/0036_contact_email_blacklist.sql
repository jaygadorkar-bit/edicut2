CREATE TABLE IF NOT EXISTS "contact_email_blacklist" (
  "email" varchar(254) PRIMARY KEY,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "contact_email_blacklist_email_normalized_check"
    CHECK ("email" = lower(btrim("email")))
);
--> statement-breakpoint
ALTER TABLE "contact_email_blacklist" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE "contact_email_blacklist" FROM PUBLIC, anon, authenticated, service_role;
