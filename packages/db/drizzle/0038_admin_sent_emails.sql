CREATE TABLE IF NOT EXISTS "admin_sent_emails" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "sent_by" uuid REFERENCES "admin_users"("id") ON DELETE SET NULL,
  "sender_email" varchar(254) NOT NULL,
  "recipient_email" varchar(254) NOT NULL,
  "recipient_name" varchar(120),
  "audience" varchar(24) DEFAULT 'general' NOT NULL,
  "channel_name" varchar(120),
  "channel_url" varchar(512),
  "subject" varchar(160) NOT NULL,
  "body" text NOT NULL,
  "email_style" varchar(16) DEFAULT 'personal' NOT NULL,
  "cta_label" varchar(60),
  "cta_url" varchar(512),
  "reply_to" varchar(254),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "admin_sent_emails_audience_check"
    CHECK ("audience" IN ('youtube_creator', 'general', 'client')),
  CONSTRAINT "admin_sent_emails_style_check"
    CHECK ("email_style" IN ('personal', 'branded')),
  CONSTRAINT "admin_sent_emails_subject_check"
    CHECK (length(btrim("subject")) BETWEEN 1 AND 160),
  CONSTRAINT "admin_sent_emails_body_check"
    CHECK (length(btrim("body")) BETWEEN 2 AND 10000)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "admin_sent_emails_created_idx"
  ON "admin_sent_emails" USING btree ("created_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "admin_sent_emails_audience_created_idx"
  ON "admin_sent_emails" USING btree ("audience", "created_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "admin_sent_emails_recipient_idx"
  ON "admin_sent_emails" USING btree ("recipient_email");
--> statement-breakpoint
ALTER TABLE "admin_sent_emails" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE "admin_sent_emails" FROM PUBLIC, anon, authenticated, service_role;
