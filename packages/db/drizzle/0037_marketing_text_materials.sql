CREATE TABLE IF NOT EXISTS "marketing_text_materials" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "title" varchar(120) NOT NULL,
  "category" varchar(24) NOT NULL,
  "content" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "marketing_text_materials_title_check"
    CHECK (length(btrim("title")) BETWEEN 1 AND 120),
  CONSTRAINT "marketing_text_materials_content_check"
    CHECK (length(btrim("content")) BETWEEN 1 AND 20000),
  CONSTRAINT "marketing_text_materials_category_check"
    CHECK ("category" IN ('client-outreach', 'social-caption', 'email', 'ad-copy', 'other'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketing_text_materials_updated_idx"
  ON "marketing_text_materials" USING btree ("updated_at" DESC);
--> statement-breakpoint
ALTER TABLE "marketing_text_materials" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE "marketing_text_materials" FROM PUBLIC, anon, authenticated, service_role;
