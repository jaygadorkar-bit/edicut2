-- The marker keeps direct conversations separate from both project groups and tickets.
-- Keep the participant ID even after account deletion so the room stays private.
ALTER TABLE "chat_rooms" ADD COLUMN "direct_manager_id" uuid
  CONSTRAINT "chat_rooms_direct_kind_check" CHECK ("direct_manager_id" IS NULL OR "kind" = 'support');--> statement-breakpoint
CREATE UNIQUE INDEX "chat_rooms_direct_pair_idx" ON "chat_rooms" ("client_id", "direct_manager_id") WHERE "direct_manager_id" IS NOT NULL;
