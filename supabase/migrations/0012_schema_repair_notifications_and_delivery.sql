-- ============================================================================
-- CREOVIO — Migration 0012: Schema Repair for notifications.dismissed_at &
-- project_download_settings.payment_amount_kobo (+ PostgREST Schema Reload)
-- Safe & idempotent to run in Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- 1. Ensure notifications has dismissed_at, category, metadata & dedupe_key
alter table public.notifications
  add column if not exists category text not null default 'project',
  add column if not exists dismissed_at timestamptz,
  add column if not exists metadata jsonb not null default '{}'::jsonb,
  add column if not exists dedupe_key text;

do $$ begin
  alter table public.notifications
    add constraint notifications_category_check
    check (category in ('project', 'file', 'collaboration', 'team', 'client', 'security'));
exception when duplicate_object then null; end $$;

create index if not exists idx_notifications_user_inbox
  on public.notifications (user_id, dismissed_at, read_at, created_at desc);

create unique index if not exists idx_notifications_user_dedupe_key
  on public.notifications (user_id, dedupe_key)
  where dedupe_key is not null;

-- 2. Ensure client_notifications has dismissed_at & collaboration fields
alter table public.client_notifications
  add column if not exists related_file_id uuid references public.project_files(id) on delete set null,
  add column if not exists action_url text,
  add column if not exists category text not null default 'collaboration',
  add column if not exists dismissed_at timestamptz,
  add column if not exists metadata jsonb not null default '{}'::jsonb,
  add column if not exists dedupe_key text;

create index if not exists idx_client_notifications_user_dismissed
  on public.client_notifications (user_id, dismissed_at, is_read, created_at desc);

-- 3. Ensure project_download_settings has payment_amount_kobo, payment_currency & payment_description
alter table public.project_download_settings
  add column if not exists payment_amount_kobo bigint not null default 0,
  add column if not exists payment_currency text not null default 'NGN',
  add column if not exists payment_description text;

do $$ begin
  alter table public.project_download_settings
    add constraint project_download_settings_payment_amount_kobo_check
    check (payment_amount_kobo >= 0);
exception when duplicate_object then null; end $$;

-- 4. Ensure payment_entitlements has guest attribution fields
alter table public.payment_entitlements
  add column if not exists guest_access_id uuid references public.project_guest_access(id) on delete set null,
  add column if not exists payer_email text;

-- 5. Refresh PostgREST schema cache immediately
notify pgrst, 'reload schema';
