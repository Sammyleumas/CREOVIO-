-- ============================================================================
-- CREOVIO — Initial Multi-Tenant PostgreSQL Schema & Row Level Security
-- Migration: 0001_initial_schema.sql
-- Covers all 27 core tables for Phases 1–10.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. ENUMS
-- ----------------------------------------------------------------------------
do $$ begin
  create type user_role as enum ('super_admin', 'creator', 'team_member', 'client');
exception when duplicate_object then null; end $$;

do $$ begin
  create type creative_profession as enum (
    'photographer',
    'videographer',
    'graphic_designer',
    'brand_identity_designer',
    'web_designer',
    'web_developer',
    'creative_agency'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type project_status as enum (
    'draft',
    'in_progress',
    'in_review',
    'revision_requested',
    'revision_in_progress',
    'approved',
    'completed',
    'archived'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type template_category as enum (
    'photography',
    'videography',
    'graphic_design',
    'brand_identity',
    'web_design_dev'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type download_policy_mode as enum (
    'immediate',
    'after_approval',
    'after_payment',
    'after_approval_and_payment',
    'disabled'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type revision_status as enum (
    'requested',
    'in_progress',
    'ready_for_review',
    'resolved',
    'declined'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type payment_status as enum (
    'pending',
    'verified',
    'failed',
    'refunded'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type subscription_status as enum (
    'trialing',
    'active',
    'past_due',
    'canceled'
  );
exception when duplicate_object then null; end $$;

-- ----------------------------------------------------------------------------
-- 2. UPDATED_AT TRIGGER HELPER
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. CORE TABLES
-- ----------------------------------------------------------------------------

-- 3.1 profiles (1:1 with auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  role user_role not null default 'creator',
  creative_profession creative_profession,
  avatar_url text,
  phone text,
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.2 workspaces (multi-tenant studio containers)
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  studio_name text not null,
  slug text not null unique,
  profession creative_profession not null default 'photographer',
  logo_url text,
  contact_email text,
  contact_phone text,
  website_url text,
  primary_color text not null default '#171918',
  accent_color text not null default '#B7D96C',
  background_color text not null default '#F7F7F4',
  custom_domain text unique,
  storage_quota_bytes bigint not null default 5368709120, -- 5 GB Starter default
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.3 workspace_members (team & agency collaborators)
create table if not exists public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  invited_email text not null,
  role text not null default 'editor' check (role in ('owner', 'admin', 'editor', 'viewer')),
  assigned_project_ids uuid[] not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'active', 'revoked')),
  invited_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, invited_email)
);

-- 3.4 clients (workspace client directory)
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  full_name text not null,
  company_name text,
  email text not null,
  phone text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, email)
);

-- 3.5 client_memberships (optional client portal links to auth.users)
create table if not exists public.client_memberships (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (client_id, user_id)
);

-- 3.6 project_templates (5 specialized presentation systems + custom)
create table if not exists public.project_templates (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  category template_category not null,
  description text not null,
  default_layout_config jsonb not null default '{}'::jsonb,
  is_system boolean not null default true,
  workspace_id uuid references public.workspaces(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.7 projects
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete restrict,
  client_id uuid references public.clients(id) on delete set null,
  template_id uuid references public.project_templates(id) on delete set null,
  template_category template_category not null default 'photography',
  title text not null,
  description text not null default '',
  brief text,
  terms text,
  cover_image_url text,
  status project_status not null default 'draft',
  start_date date,
  deadline date,
  revision_limit integer not null default 3 check (revision_limit >= 0),
  revisions_used integer not null default 0 check (revisions_used >= 0),
  visibility text not null default 'private' check (visibility in ('private', 'link', 'password', 'portal_only')),
  presentation_config jsonb not null default '{}'::jsonb,
  is_published boolean not null default false,
  published_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.8 project_sections (customizable project presentation website blocks)
create table if not exists public.project_sections (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  section_type text not null,
  title text not null default '',
  subtitle text,
  sort_order integer not null default 0,
  layout_variant text not null default 'default',
  content jsonb not null default '{}'::jsonb,
  is_visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.9 project_files (logical deliverable records, separate from original binary versions)
create table if not exists public.project_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  section_id uuid references public.project_sections(id) on delete set null,
  uploaded_by uuid references public.profiles(id) on delete set null,
  original_filename text not null,
  file_extension text not null,
  mime_type text not null,
  file_size_bytes bigint not null check (file_size_bytes >= 0),
  sha256_checksum text not null,
  current_version integer not null default 1,
  collection_name text,
  caption text,
  is_client_favorite boolean not null default false,
  is_client_selected boolean not null default false,
  download_enabled boolean not null default true,
  sort_order integer not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.10 file_versions (immutable original binaries stored in Cloudflare R2)
create table if not exists public.file_versions (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.project_files(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  version_number integer not null check (version_number >= 1),
  r2_object_key text not null unique,
  original_filename text not null,
  mime_type text not null,
  file_size_bytes bigint not null check (file_size_bytes >= 0),
  sha256_checksum text not null,
  uploaded_by uuid references public.profiles(id) on delete set null,
  version_notes text,
  created_at timestamptz not null default now(),
  unique (file_id, version_number)
);

-- 3.11 file_previews (separate optimized previews — NEVER overwrite originals)
create table if not exists public.file_previews (
  id uuid primary key default gen_random_uuid(),
  file_version_id uuid not null references public.file_versions(id) on delete cascade,
  preview_type text not null check (preview_type in ('thumbnail', 'web_optimized', 'video_stream', 'poster_frame')),
  r2_preview_key text not null,
  mime_type text not null,
  width integer,
  height integer,
  duration_seconds numeric,
  file_size_bytes bigint not null default 0,
  created_at timestamptz not null default now()
);

-- 3.12 download_policies (project & file-level backend enforcement)
create table if not exists public.download_policies (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique references public.projects(id) on delete cascade,
  policy_mode download_policy_mode not null default 'after_approval',
  allow_all_downloads boolean not null default true,
  allow_zip_download boolean not null default true,
  require_client_approval boolean not null default true,
  require_verified_payment boolean not null default false,
  link_expires_at timestamptz,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.13 download_logs (audit log of every authorized original download)
create table if not exists public.download_logs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  file_id uuid references public.project_files(id) on delete set null,
  file_version_id uuid references public.file_versions(id) on delete set null,
  downloaded_by_user_id uuid references public.profiles(id) on delete set null,
  downloaded_by_email text,
  download_kind text not null default 'single' check (download_kind in ('single', 'zip')),
  ip_address text,
  user_agent text,
  created_at timestamptz not null default now()
);

-- 3.14 project_shares (unique shareable URLs, optional passcode & expiry)
create table if not exists public.project_shares (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  share_slug text not null unique,
  passcode_hash text,
  expires_at timestamptz,
  allow_guest_comments boolean not null default true,
  track_views boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.15 project_feedback (general & file-level client comments + video timestamps)
create table if not exists public.project_feedback (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  file_id uuid references public.project_files(id) on delete cascade,
  file_version_id uuid references public.file_versions(id) on delete set null,
  author_user_id uuid references public.profiles(id) on delete set null,
  author_name text not null,
  author_email text,
  body text not null,
  video_timestamp_seconds numeric,
  status text not null default 'open' check (status in ('open', 'resolved')),
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.16 feedback_annotations (x/y pin coordinates tied to image/design version)
create table if not exists public.feedback_annotations (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null references public.project_feedback(id) on delete cascade,
  file_id uuid not null references public.project_files(id) on delete cascade,
  file_version_id uuid references public.file_versions(id) on delete set null,
  x_percent numeric(6,3) not null check (x_percent >= 0 and x_percent <= 100),
  y_percent numeric(6,3) not null check (y_percent >= 0 and y_percent <= 100),
  marker_number integer not null default 1,
  created_at timestamptz not null default now()
);

-- 3.17 messages (realtime project conversations)
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  sender_user_id uuid references public.profiles(id) on delete set null,
  sender_name text not null,
  sender_role user_role not null default 'client',
  body text not null,
  read_by_creator_at timestamptz,
  read_by_client_at timestamptz,
  created_at timestamptz not null default now()
);

-- 3.18 message_attachments
create table if not exists public.message_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  r2_object_key text not null,
  filename text not null,
  mime_type text not null,
  file_size_bytes bigint not null default 0,
  created_at timestamptz not null default now()
);

-- 3.19 approvals
create table if not exists public.approvals (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  approved_by_user_id uuid references public.profiles(id) on delete set null,
  approved_by_name text not null,
  approved_by_email text not null,
  approved_version_label text not null default 'V1',
  notes text,
  created_at timestamptz not null default now()
);

-- 3.20 revision_requests
create table if not exists public.revision_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  requested_by_user_id uuid references public.profiles(id) on delete set null,
  requested_by_name text not null,
  requested_by_email text,
  round_number integer not null default 1,
  description text not null,
  status revision_status not null default 'requested',
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.21 project_activity (chronological audit & collaboration timeline)
create table if not exists public.project_activity (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  actor_user_id uuid references public.profiles(id) on delete set null,
  actor_name text not null,
  action_type text not null,
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 3.22 notifications
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  workspace_id uuid references public.workspaces(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  type text not null,
  category text not null default 'project',
  title text not null,
  body text not null,
  action_url text,
  read_at timestamptz,
  dismissed_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  dedupe_key text,
  created_at timestamptz not null default now()
);

-- 3.23 subscriptions (creator workspace Paystack plans)
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null unique references public.workspaces(id) on delete cascade,
  plan_code text not null default 'starter',
  plan_name text not null default 'Starter',
  status subscription_status not null default 'active',
  paystack_customer_code text,
  paystack_subscription_code text,
  paystack_email_token text,
  storage_limit_bytes bigint not null default 5368709120,
  active_projects_limit integer not null default 5,
  team_members_limit integer not null default 1,
  custom_branding_enabled boolean not null default false,
  custom_domain_enabled boolean not null default false,
  current_period_start timestamptz,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.24 payment_transactions (subscriptions + one-time client delivery payments)
create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  payer_email text not null,
  transaction_kind text not null check (transaction_kind in ('subscription', 'project_payment')),
  paystack_reference text not null unique,
  amount_minor bigint not null check (amount_minor >= 0),
  currency text not null default 'NGN',
  status payment_status not null default 'pending',
  verified_at timestamptz,
  gateway_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.25 storage_usage (materialized/tracked usage per workspace)
create table if not exists public.storage_usage (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  originals_bytes bigint not null default 0,
  previews_bytes bigint not null default 0,
  attachments_bytes bigint not null default 0,
  total_bytes bigint generated always as (originals_bytes + previews_bytes + attachments_bytes) stored,
  file_count integer not null default 0,
  updated_at timestamptz not null default now()
);

-- 3.26 analytics_events (real view/download/engagement telemetry)
create table if not exists public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  event_type text not null,
  visitor_hash text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 3.27 platform_settings (Super Admin plan & system configuration)
create table if not exists public.platform_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 4. INDEXES
-- ----------------------------------------------------------------------------
create index if not exists idx_workspaces_owner on public.workspaces(owner_id);
create index if not exists idx_workspace_members_user on public.workspace_members(user_id);
create index if not exists idx_projects_workspace on public.projects(workspace_id);
create index if not exists idx_projects_status on public.projects(status);
create index if not exists idx_project_files_project on public.project_files(project_id);
create index if not exists idx_file_versions_file on public.file_versions(file_id);
create index if not exists idx_project_shares_slug on public.project_shares(share_slug);
create index if not exists idx_messages_project_created on public.messages(project_id, created_at desc);
create index if not exists idx_notifications_user_unread on public.notifications(user_id, read_at);
create index if not exists idx_analytics_workspace_created on public.analytics_events(workspace_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 5. UPDATED_AT TRIGGERS
-- ----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'workspaces', 'workspace_members', 'clients',
    'project_templates', 'projects', 'project_sections', 'project_files',
    'download_policies', 'project_shares', 'project_feedback',
    'revision_requests', 'subscriptions', 'payment_transactions'
  ] loop
    execute format('drop trigger if exists trg_%I_updated_at on public.%I', t, t);
    execute format(
      'create trigger trg_%I_updated_at before update on public.%I for each row execute function public.set_updated_at()',
      t, t
    );
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 6. AUTH SIGNUP PROFILE TRIGGER
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 7. ROW LEVEL SECURITY (RLS) HELPERS & POLICIES
-- ----------------------------------------------------------------------------
create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'super_admin'
  );
$$;

create or replace function public.has_workspace_access(target_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_super_admin()
  or exists (
    select 1 from public.workspaces w
    where w.id = target_workspace_id and w.owner_id = auth.uid()
  )
  or exists (
    select 1 from public.workspace_members wm
    where wm.workspace_id = target_workspace_id
      and wm.user_id = auth.uid()
      and wm.status = 'active'
  );
$$;

create or replace function public.is_project_client(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.projects p
    join public.client_memberships cm on cm.client_id = p.client_id
    where p.id = target_project_id and cm.user_id = auth.uid()
  );
$$;

-- Enable RLS across all 27 tables
alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.clients enable row level security;
alter table public.client_memberships enable row level security;
alter table public.project_templates enable row level security;
alter table public.projects enable row level security;
alter table public.project_sections enable row level security;
alter table public.project_files enable row level security;
alter table public.file_versions enable row level security;
alter table public.file_previews enable row level security;
alter table public.download_policies enable row level security;
alter table public.download_logs enable row level security;
alter table public.project_shares enable row level security;
alter table public.project_feedback enable row level security;
alter table public.feedback_annotations enable row level security;
alter table public.messages enable row level security;
alter table public.message_attachments enable row level security;
alter table public.approvals enable row level security;
alter table public.revision_requests enable row level security;
alter table public.project_activity enable row level security;
alter table public.notifications enable row level security;
alter table public.subscriptions enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.storage_usage enable row level security;
alter table public.analytics_events enable row level security;
alter table public.platform_settings enable row level security;

-- profiles
create policy "profiles_select_own_or_admin" on public.profiles
  for select using (id = auth.uid() or public.is_super_admin());
create policy "profiles_insert_own" on public.profiles
  for insert with check (id = auth.uid());
create policy "profiles_update_own" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- workspaces
create policy "workspaces_select_member" on public.workspaces
  for select using (owner_id = auth.uid() or public.has_workspace_access(id));
create policy "workspaces_insert_owner" on public.workspaces
  for insert with check (owner_id = auth.uid());
create policy "workspaces_update_owner" on public.workspaces
  for update using (owner_id = auth.uid() or public.is_super_admin());

-- workspace_members
create policy "workspace_members_select" on public.workspace_members
  for select using (public.has_workspace_access(workspace_id) or user_id = auth.uid());
create policy "workspace_members_manage" on public.workspace_members
  for all using (
    exists (select 1 from public.workspaces w where w.id = workspace_id and w.owner_id = auth.uid())
    or public.is_super_admin()
  );

-- clients & memberships
create policy "clients_workspace_access" on public.clients
  for all using (public.has_workspace_access(workspace_id));
create policy "client_memberships_access" on public.client_memberships
  for select using (user_id = auth.uid() or public.has_workspace_access(workspace_id));

-- project_templates
create policy "templates_read_system_or_workspace" on public.project_templates
  for select using (is_system = true or (workspace_id is not null and public.has_workspace_access(workspace_id)));
create policy "templates_manage_workspace" on public.project_templates
  for all using (workspace_id is not null and public.has_workspace_access(workspace_id));

-- projects
create policy "projects_select_access" on public.projects
  for select using (public.has_workspace_access(workspace_id) or public.is_project_client(id));
create policy "projects_write_workspace" on public.projects
  for all using (public.has_workspace_access(workspace_id));

-- project_sections
create policy "sections_select" on public.project_sections
  for select using (
    exists (
      select 1 from public.projects p
      where p.id = project_id and (public.has_workspace_access(p.workspace_id) or public.is_project_client(p.id))
    )
  );
create policy "sections_write" on public.project_sections
  for all using (
    exists (select 1 from public.projects p where p.id = project_id and public.has_workspace_access(p.workspace_id))
  );

-- project_files, file_versions, file_previews
create policy "files_select" on public.project_files
  for select using (public.has_workspace_access(workspace_id) or public.is_project_client(project_id));
create policy "files_write" on public.project_files
  for all using (public.has_workspace_access(workspace_id));

create policy "versions_select" on public.file_versions
  for select using (
    exists (
      select 1 from public.projects p
      where p.id = project_id and (public.has_workspace_access(p.workspace_id) or public.is_project_client(p.id))
    )
  );
create policy "versions_write" on public.file_versions
  for all using (
    exists (select 1 from public.projects p where p.id = project_id and public.has_workspace_access(p.workspace_id))
  );

create policy "previews_select" on public.file_previews
  for select using (
    exists (
      select 1 from public.file_versions fv
      join public.projects p on p.id = fv.project_id
      where fv.id = file_version_id and (public.has_workspace_access(p.workspace_id) or public.is_project_client(p.id))
    )
  );

-- download_policies, download_logs, project_shares
create policy "download_policies_select" on public.download_policies
  for select using (
    exists (
      select 1 from public.projects p
      where p.id = project_id and (public.has_workspace_access(p.workspace_id) or public.is_project_client(p.id))
    )
  );
create policy "download_policies_write" on public.download_policies
  for all using (
    exists (select 1 from public.projects p where p.id = project_id and public.has_workspace_access(p.workspace_id))
  );

create policy "download_logs_select" on public.download_logs
  for select using (
    exists (select 1 from public.projects p where p.id = project_id and public.has_workspace_access(p.workspace_id))
  );

create policy "project_shares_workspace" on public.project_shares
  for all using (
    exists (select 1 from public.projects p where p.id = project_id and public.has_workspace_access(p.workspace_id))
  );

-- collaboration tables (feedback, annotations, messages, attachments, approvals, revisions, activity)
create policy "feedback_access" on public.project_feedback
  for all using (
    exists (
      select 1 from public.projects p
      where p.id = project_id and (public.has_workspace_access(p.workspace_id) or public.is_project_client(p.id))
    )
  );

create policy "annotations_access" on public.feedback_annotations
  for all using (
    exists (
      select 1 from public.project_files pf
      where pf.id = file_id and (public.has_workspace_access(pf.workspace_id) or public.is_project_client(pf.project_id))
    )
  );

create policy "messages_access" on public.messages
  for all using (public.has_workspace_access(workspace_id) or public.is_project_client(project_id));

create policy "message_attachments_access" on public.message_attachments
  for select using (
    exists (
      select 1 from public.messages m
      where m.id = message_id and (public.has_workspace_access(m.workspace_id) or public.is_project_client(m.project_id))
    )
  );

create policy "approvals_access" on public.approvals
  for all using (
    exists (
      select 1 from public.projects p
      where p.id = project_id and (public.has_workspace_access(p.workspace_id) or public.is_project_client(p.id))
    )
  );

create policy "revisions_access" on public.revision_requests
  for all using (
    exists (
      select 1 from public.projects p
      where p.id = project_id and (public.has_workspace_access(p.workspace_id) or public.is_project_client(p.id))
    )
  );

create policy "activity_select" on public.project_activity
  for select using (public.has_workspace_access(workspace_id) or public.is_project_client(project_id));

-- notifications, subscriptions, payments, storage, analytics, platform_settings
create policy "notifications_own" on public.notifications
  for all using (user_id = auth.uid());

create policy "subscriptions_workspace" on public.subscriptions
  for select using (public.has_workspace_access(workspace_id));
create policy "subscriptions_insert_owner" on public.subscriptions
  for insert with check (
    plan_code = 'starter'
    and exists (select 1 from public.workspaces w where w.id = workspace_id and w.owner_id = auth.uid())
  );

create policy "transactions_workspace" on public.payment_transactions
  for select using (public.has_workspace_access(workspace_id));

create policy "storage_workspace" on public.storage_usage
  for select using (public.has_workspace_access(workspace_id));
create policy "storage_usage_insert_owner" on public.storage_usage
  for insert with check (
    exists (select 1 from public.workspaces w where w.id = workspace_id and w.owner_id = auth.uid())
  );

create policy "analytics_workspace" on public.analytics_events
  for select using (public.has_workspace_access(workspace_id));

create policy "platform_settings_read" on public.platform_settings
  for select using (true);
create policy "platform_settings_admin_write" on public.platform_settings
  for all using (public.is_super_admin());

-- ----------------------------------------------------------------------------
-- 8. SEED REUSABLE SYSTEM TEMPLATES & PLATFORM PLANS
-- ----------------------------------------------------------------------------
insert into public.project_templates (slug, name, category, description, default_layout_config, is_system)
values
  (
    'editorial-photography',
    'Editorial Photography Gallery',
    'photography',
    'Large photographic hero, masonry collections, client favorites & selection, fullscreen lightbox, and lossless RAW/TIFF delivery.',
    '{"heroStyle":"full-bleed","galleryLayout":"masonry","allowFavorites":true}'::jsonb,
    true
  ),
  (
    'cinema-videography',
    'Cinema & Film Screening Room',
    'videography',
    'Cinematic widescreen player, reel collections, timestamp-pinned client review notes, and uncompressed master downloads.',
    '{"heroStyle":"cinema-reel","playerControls":"frame-accurate","timestampFeedback":true}'::jsonb,
    true
  ),
  (
    'graphic-design-showcase',
    'Graphic Design & Print Studio',
    'graphic_design',
    'Poster & campaign gallery, side-by-side version comparison, pinned visual annotations, and PSD/AI/PDF handover.',
    '{"heroStyle":"split-editorial","compareVersions":true,"annotations":true}'::jsonb,
    true
  ),
  (
    'brand-identity-system',
    'Brand Identity Presentation',
    'brand_identity',
    'Interactive 3D emblem showcase, logo construction & clear-space grid, color palette HEX specs, typography, and guidelines PDF.',
    '{"heroStyle":"3d-emblem","showClearSpace":true,"showColorSpecs":true}'::jsonb,
    true
  ),
  (
    'web-design-development',
    'Web Design & Dev Handover',
    'web_design_dev',
    'Interactive desktop, tablet & mobile device previews, live staging URL, design system tokens, and ZIP source handover.',
    '{"heroStyle":"device-stage","deviceFrames":["desktop","tablet","mobile"]}'::jsonb,
    true
  )
on conflict (slug) do nothing;

insert into public.platform_settings (key, value)
values (
  'subscription_plans',
  '[
    {"code":"starter","name":"Starter","currency":"NGN","priceMonthlyNgn":0,"priceYearlyNgn":0,"storageBytes":5368709120,"activeProjectsLimit":5,"teamMembersLimit":1,"customBranding":false},
    {"code":"pro","name":"Pro","currency":"NGN","priceMonthlyNgn":999,"priceYearlyNgn":9588,"storageBytes":107374182400,"activeProjectsLimit":25,"teamMembersLimit":5,"customBranding":true},
    {"code":"agency","name":"Agency","currency":"NGN","priceMonthlyNgn":4999,"priceYearlyNgn":47988,"storageBytes":1099511627776,"activeProjectsLimit":999,"teamMembersLimit":25,"customBranding":true}
  ]'::jsonb
)
on conflict (key) do nothing;
