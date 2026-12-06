CREATE TABLE IF NOT EXISTS public.whatsapp_notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  phone varchar(16) NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{6,14}$'),
  opted_in_at timestamptz NOT NULL DEFAULT now(),
  opted_out_at timestamptz
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS whatsapp_notification_preferences_phone_idx
  ON public.whatsapp_notification_preferences (phone) WHERE opted_out_at IS NULL;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS public.whatsapp_notification_sends (
  event_key varchar(90) PRIMARY KEY,
  reserved_at timestamptz NOT NULL DEFAULT now(),
  message_id varchar(255),
  status varchar(12) NOT NULL DEFAULT 'reserved'
    CHECK (status IN ('reserved', 'accepted', 'unknown'))
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS whatsapp_notification_sends_reserved_at_idx
  ON public.whatsapp_notification_sends (reserved_at);--> statement-breakpoint
ALTER TABLE public.whatsapp_notification_preferences ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.whatsapp_notification_sends ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE public.whatsapp_notification_preferences, public.whatsapp_notification_sends
  FROM PUBLIC, anon, authenticated, service_role;
