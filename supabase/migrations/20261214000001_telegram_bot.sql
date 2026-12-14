CREATE TABLE IF NOT EXISTS public.telegram_bot_sessions (
    chat_id bigint PRIMARY KEY,
    state text NOT NULL,
    context text,
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.telegram_bot_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.telegram_bot_sessions FROM PUBLIC, anon, authenticated;
