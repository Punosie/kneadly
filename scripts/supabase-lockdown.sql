-- Supabase only (not a Prisma migration, so the local database is unaffected).
-- The app talks to Postgres through Prisma as the table owner and never uses Supabase's Data API
-- (PostgREST). Turning on row-level security with no policies makes every public table unreadable
-- through the Data API (anon/authenticated keys) while the owner connection keeps full access.
-- Safe to re-run; run it again after migrations that add tables.
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;
