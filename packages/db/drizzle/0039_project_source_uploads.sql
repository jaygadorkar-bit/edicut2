CREATE TABLE IF NOT EXISTS "project_source_uploads" (
  "id" uuid PRIMARY KEY NOT NULL,
  "owner_id" uuid NOT NULL REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action,
  "project_id" uuid REFERENCES "public"."workspace_projects"("id") ON DELETE cascade ON UPDATE no action,
  "project_file_id" uuid REFERENCES "public"."workspace_project_files"("id") ON DELETE set null ON UPDATE no action,
  "subscription_id" uuid REFERENCES "public"."customer_subscriptions"("id") ON DELETE set null ON UPDATE no action,
  "actor_key" varchar(64) NOT NULL,
  "file_name" varchar(200) NOT NULL,
  "mime" varchar(120) NOT NULL,
  "bytes" bigint NOT NULL,
  "session_uri" text,
  "drive_file_id" varchar(240),
  "drive_verified" boolean DEFAULT false NOT NULL,
  "received_bytes" bigint DEFAULT 0 NOT NULL,
  "status" varchar(16) DEFAULT 'starting' NOT NULL,
  "payment_confirmed" boolean DEFAULT false NOT NULL,
  "payment_verification_source" varchar(160),
  "lease_until" timestamp with time zone,
  "expires_at" timestamp with time zone DEFAULT now() + interval '1 day' NOT NULL,
  "uploaded_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "project_source_uploads_size_check" CHECK ("bytes" BETWEEN 1 AND 10737418240 AND "received_bytes" BETWEEN 0 AND "bytes"),
  CONSTRAINT "project_source_uploads_status_check" CHECK ("status" IN ('starting','uploading','uploaded','saved','failed','deleted'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_source_uploads_owner_created_idx"
  ON "project_source_uploads" USING btree ("owner_id", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_source_uploads_project_idx"
  ON "project_source_uploads" USING btree ("project_id", "created_at");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "project_source_uploads_drive_file_idx"
  ON "project_source_uploads" USING btree ("drive_file_id")
  WHERE "drive_file_id" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "project_source_uploads" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE "project_source_uploads" FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON TABLE "project_source_uploads" FROM anon; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN REVOKE ALL ON TABLE "project_source_uploads" FROM authenticated; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'service_role') THEN REVOKE ALL ON TABLE "project_source_uploads" FROM service_role; END IF;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "project_file_upload_audits" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "upload_id" uuid REFERENCES "public"."project_source_uploads"("id") ON DELETE set null ON UPDATE no action,
  "owner_id" uuid NOT NULL REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action,
  "project_id" uuid REFERENCES "public"."workspace_projects"("id") ON DELETE cascade ON UPDATE no action,
  "actor_id" uuid,
  "actor_key" varchar(64) NOT NULL,
  "actor_role" varchar(32) NOT NULL,
  "event_type" varchar(32) NOT NULL,
  "status" varchar(24) NOT NULL,
  "file_name" varchar(200) NOT NULL,
  "mime" varchar(120) NOT NULL,
  "bytes" bigint NOT NULL,
  "storage_provider" varchar(32) DEFAULT 'google_drive' NOT NULL,
  "drive_file_id" varchar(240),
  "payment_confirmed" boolean DEFAULT false NOT NULL,
  "payment_source" varchar(160),
  "reason" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_file_upload_audits_project_created_idx"
  ON "project_file_upload_audits" USING btree ("project_id", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_file_upload_audits_owner_created_idx"
  ON "project_file_upload_audits" USING btree ("owner_id", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_file_upload_audits_upload_idx"
  ON "project_file_upload_audits" USING btree ("upload_id", "created_at");
--> statement-breakpoint
ALTER TABLE "project_file_upload_audits" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE "project_file_upload_audits" FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON TABLE "project_file_upload_audits" FROM anon; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN REVOKE ALL ON TABLE "project_file_upload_audits" FROM authenticated; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'service_role') THEN REVOKE ALL ON TABLE "project_file_upload_audits" FROM service_role; END IF;
END $$;
