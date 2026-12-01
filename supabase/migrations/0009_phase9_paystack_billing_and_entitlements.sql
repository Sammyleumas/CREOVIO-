-- ============================================================================
-- CREOVIO — Phase 9: Paystack Billing, Subscriptions, Quotas & Entitlements
-- Migration: 0009_phase9_paystack_billing_and_entitlements.sql
-- Safe & idempotent to run in Supabase SQL Editor after 0001–0008 migrations.
-- Does NOT modify or drop existing data.
-- ============================================================================

-- 1. Extend subscriptions with billing interval, minor-unit amount & cancellation flags
alter table public.subscriptions
  add column if not exists billing_interval text not null default 'monthly'
    check (billing_interval in ('monthly', 'annual')),
  add column if not exists amount_minor bigint not null default 0
    check (amount_minor >= 0),
  add column if not exists cancel_at_period_end boolean not null default false,
  add column if not exists cancelled_at timestamptz;

-- 2. Extend project_download_settings with project deliverable price & currency
alter table public.project_download_settings
  add column if not exists payment_amount_kobo bigint not null default 0
    check (payment_amount_kobo >= 0),
  add column if not exists payment_currency text not null default 'NGN',
  add column if not exists payment_description text;

-- 3. Extend payment_entitlements to support guest checkout attribution & payer email
alter table public.payment_entitlements
  add column if not exists guest_access_id uuid references public.project_guest_access(id) on delete set null,
  add column if not exists payer_email text;

create index if not exists idx_payment_entitlements_provider_ref
  on public.payment_entitlements (provider_reference)
  where provider_reference is not null;

create index if not exists idx_payment_transactions_workspace_created
  on public.payment_transactions (workspace_id, created_at desc);

create index if not exists idx_payment_transactions_project
  on public.payment_transactions (project_id, created_at desc)
  where project_id is not null;

-- 4. payment_webhook_events (Idempotent Paystack HMAC-SHA512 webhook audit log)
create table if not exists public.payment_webhook_events (
  id uuid primary key default gen_random_uuid(),
  event_key text not null unique,
  event_type text not null,
  paystack_reference text,
  signature_valid boolean not null default false,
  processed_at timestamptz,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_payment_webhook_events_ref
  on public.payment_webhook_events (paystack_reference, created_at desc);

-- ============================================================================
-- 5. Row-Level Security (RLS) Policies for Billing & Entitlements
-- ============================================================================
alter table public.subscriptions enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.payment_webhook_events enable row level security;

drop policy if exists "subscriptions_workspace_read" on public.subscriptions;
create policy "subscriptions_workspace_read"
  on public.subscriptions for select
  using (
    public.is_workspace_member(workspace_id)
    or public.is_super_admin()
  );

drop policy if exists "subscriptions_owner_insert" on public.subscriptions;
create policy "subscriptions_owner_insert"
  on public.subscriptions for insert
  with check (
    exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.owner_id = auth.uid()
    )
    or public.is_super_admin()
  );

drop policy if exists "subscriptions_owner_update" on public.subscriptions;
create policy "subscriptions_owner_update"
  on public.subscriptions for update
  using (
    exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.owner_id = auth.uid()
    )
    or public.is_super_admin()
  );

drop policy if exists "payment_transactions_workspace_read" on public.payment_transactions;
create policy "payment_transactions_workspace_read"
  on public.payment_transactions for select
  using (
    public.is_workspace_member(workspace_id)
    or public.is_super_admin()
  );

drop policy if exists "payment_webhook_events_super_admin_read" on public.payment_webhook_events;
create policy "payment_webhook_events_super_admin_read"
  on public.payment_webhook_events for select
  using (public.is_super_admin());
