-- ============================================================================
-- CREOVIO — Phase 10: Super Admin Console, Platform Config & Custom Domains
-- Migration: 0010_phase10_super_admin_and_platform.sql
-- Safe & idempotent to run in Supabase SQL Editor after 0001–0009 migrations.
-- Does NOT modify or drop existing data.
-- ============================================================================

-- 1. Extend workspaces with custom presentation domain verification & suspension status
alter table public.workspaces
  add column if not exists custom_domain_status text not null default 'none'
    check (custom_domain_status in ('none', 'pending', 'verified', 'failed')),
  add column if not exists custom_domain_verification_token text,
  add column if not exists custom_domain_verified_at timestamptz,
  add column if not exists is_suspended boolean not null default false,
  add column if not exists suspended_reason text;

create index if not exists idx_workspaces_custom_domain
  on public.workspaces (custom_domain)
  where custom_domain is not null;

-- 2. platform_audit_logs (Immutable Super Admin governance trail)
create table if not exists public.platform_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references public.profiles(id) on delete set null,
  actor_email text,
  action_type text not null,
  target_workspace_id uuid references public.workspaces(id) on delete set null,
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_platform_audit_logs_created
  on public.platform_audit_logs (created_at desc);

create index if not exists idx_platform_audit_logs_workspace
  on public.platform_audit_logs (target_workspace_id, created_at desc)
  where target_workspace_id is not null;

-- 3. Seed default plan_catalog & platform_policies in platform_settings
insert into public.platform_settings (key, value)
values (
  'plan_catalog',
  '{
    "currency": "NGN",
    "plans": [
      {
        "code": "starter",
        "name": "Starter",
        "audience": "For solo creators evaluating workflows",
        "monthly_amount_minor": 0,
        "annual_monthly_equivalent_minor": 0,
        "annual_amount_minor": 0,
        "storage_limit_bytes": 5368709120,
        "active_projects_limit": 5,
        "team_members_limit": 1,
        "custom_branding_enabled": false,
        "custom_domain_enabled": false,
        "features": [
          "5 GB zero-loss vault storage",
          "Up to 5 active projects",
          "1 workspace seat",
          "All 5 presentation templates",
          "Approval-locked downloads"
        ]
      },
      {
        "code": "pro",
        "name": "Pro",
        "audience": "For independent photographers, directors & designers",
        "monthly_amount_minor": 99900,
        "annual_monthly_equivalent_minor": 79900,
        "annual_amount_minor": 958800,
        "storage_limit_bytes": 107374182400,
        "active_projects_limit": 25,
        "team_members_limit": 5,
        "custom_branding_enabled": true,
        "custom_domain_enabled": false,
        "features": [
          "100 GB zero-loss vault storage",
          "Up to 25 active projects",
          "5 team collaborators",
          "Custom studio logo, palette & branding",
          "Paystack client payment locks & ZIP exports"
        ]
      },
      {
        "code": "agency",
        "name": "Agency",
        "audience": "For multi-disciplinary creative studios & teams",
        "monthly_amount_minor": 499900,
        "annual_monthly_equivalent_minor": 399900,
        "annual_amount_minor": 4798800,
        "storage_limit_bytes": 1099511627776,
        "active_projects_limit": -1,
        "team_members_limit": 25,
        "custom_branding_enabled": true,
        "custom_domain_enabled": true,
        "features": [
          "1 TB zero-loss vault storage",
          "Unlimited active projects",
          "25 team seats with project-level permissions",
          "Custom presentation domains",
          "Full client portal & studio analytics"
        ]
      }
    ]
  }'::jsonb
)
on conflict (key) do nothing;

insert into public.platform_settings (key, value)
values (
  'platform_policies',
  '{
    "allow_new_registrations": true,
    "require_email_verification": true,
    "maintenance_notice": "",
    "max_upload_file_bytes": 5368709120,
    "allow_custom_domains": true
  }'::jsonb
)
on conflict (key) do nothing;

-- ============================================================================
-- 4. Row-Level Security (RLS) Policies for Platform Settings & Audit Logs
-- ============================================================================
alter table public.platform_settings enable row level security;
alter table public.platform_audit_logs enable row level security;

drop policy if exists "platform_settings_public_catalog_read" on public.platform_settings;
create policy "platform_settings_public_catalog_read"
  on public.platform_settings for select
  using (
    key = 'plan_catalog'
    or public.is_super_admin()
  );

drop policy if exists "platform_settings_super_admin_write" on public.platform_settings;
create policy "platform_settings_super_admin_write"
  on public.platform_settings for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "platform_audit_logs_super_admin_all" on public.platform_audit_logs;
create policy "platform_audit_logs_super_admin_all"
  on public.platform_audit_logs for all
  using (public.is_super_admin())
  with check (public.is_super_admin());
