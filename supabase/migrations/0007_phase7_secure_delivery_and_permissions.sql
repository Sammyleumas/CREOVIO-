-- ============================================================================
-- CREOVIO — Phase 7: Secure File Delivery, Original Protection & Permissions
-- Migration: 0007_phase7_secure_delivery_and_permissions.sql
-- Safe to execute in Supabase SQL Editor after 0001–0006 migrations.
-- Does NOT modify or drop existing data.
-- ============================================================================

-- 1. project_download_settings (Project-wide default download policy & ZIP controls)
create table if not exists public.project_download_settings (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique references public.projects(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  downloads_enabled boolean not null default true,
  default_permission_mode text not null default 'approval_required' check (
    default_permission_mode in (
      'always_available',
      'disabled',
      'approval_required',
      'payment_required',
      'approval_and_payment_required'
    )
  ),
  approval_required boolean not null default true,
  payment_required boolean not null default false,
  payment_amount_kobo bigint not null default 0 check (payment_amount_kobo >= 0),
  payment_currency text not null default 'NGN',
  payment_description text,
  zip_download_enabled boolean not null default true,
  default_expiration timestamptz,
  delivery_instructions text,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_project_download_settings_workspace
  on public.project_download_settings (workspace_id, project_id);

drop trigger if exists trg_project_download_settings_updated_at on public.project_download_settings;
create trigger trg_project_download_settings_updated_at
  before update on public.project_download_settings
  for each row execute function public.set_updated_at();

-- Backfill existing download_policies rows non-destructively into project_download_settings
insert into public.project_download_settings (
  project_id,
  workspace_id,
  downloads_enabled,
  default_permission_mode,
  approval_required,
  payment_required,
  zip_download_enabled,
  default_expiration,
  updated_by
)
select
  dp.project_id,
  p.workspace_id,
  dp.allow_all_downloads,
  case
    when not dp.allow_all_downloads or dp.policy_mode::text = 'disabled' then 'disabled'
    when dp.policy_mode::text = 'always_enabled' then 'always_available'
    when dp.policy_mode::text = 'after_payment' then 'payment_required'
    when dp.policy_mode::text = 'after_approval_and_payment' then 'approval_and_payment_required'
    else 'approval_required'
  end,
  dp.require_client_approval,
  dp.require_verified_payment,
  dp.allow_zip_download,
  dp.link_expires_at,
  dp.updated_by
from public.download_policies dp
join public.projects p on p.id = dp.project_id
on conflict (project_id) do nothing;

-- 2. file_download_settings (Per-file override & individual download rules)
create table if not exists public.file_download_settings (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null unique references public.project_files(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  override_project_default boolean not null default false,
  downloads_enabled boolean not null default true,
  permission_mode text not null default 'always_available' check (
    permission_mode in (
      'always_available',
      'disabled',
      'approval_required',
      'payment_required',
      'approval_and_payment_required'
    )
  ),
  approval_required boolean not null default false,
  payment_required boolean not null default false,
  expires_at timestamptz,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_file_download_settings_project
  on public.file_download_settings (project_id, file_id);

drop trigger if exists trg_file_download_settings_updated_at on public.file_download_settings;
create trigger trg_file_download_settings_updated_at
  before update on public.file_download_settings
  for each row execute function public.set_updated_at();

-- 3. payment_entitlements (Trusted Backend Payment Entitlement Interface for Phase 10 Paystack)
create table if not exists public.payment_entitlements (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  file_id uuid references public.project_files(id) on delete cascade,
  client_user_id uuid references public.profiles(id) on delete set null,
  entitlement_status text not null default 'required' check (
    entitlement_status in ('required', 'pending', 'verified', 'failed', 'refunded', 'revoked')
  ),
  provider text not null default 'paystack_pending',
  provider_reference text,
  amount_kobo bigint,
  currency text not null default 'NGN',
  verified_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz,
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_payment_entitlements_project_client
  on public.payment_entitlements (project_id, client_user_id, entitlement_status);

create index if not exists idx_payment_entitlements_file
  on public.payment_entitlements (project_id, file_id, entitlement_status);

drop trigger if exists trg_payment_entitlements_updated_at on public.payment_entitlements;
create trigger trg_payment_entitlements_updated_at
  before update on public.payment_entitlements
  for each row execute function public.set_updated_at();

-- 4. download_records (Full Audit Log for Allowed & Denied Individual / ZIP Downloads)
create table if not exists public.download_records (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  file_id uuid references public.project_files(id) on delete set null,
  file_version_id uuid references public.file_versions(id) on delete set null,
  version_number integer,
  requester_user_id uuid references public.profiles(id) on delete set null,
  requester_guest_access_id uuid references public.project_guest_access(id) on delete set null,
  requester_label text,
  download_method text not null default 'individual' check (download_method in ('individual', 'zip')),
  authorization_status text not null check (authorization_status in ('allowed', 'denied')),
  denial_reason text,
  original_filename text,
  file_size_bytes bigint,
  ip_hash text,
  user_agent_summary text,
  created_at timestamptz not null default now()
);

create index if not exists idx_download_records_project_created
  on public.download_records (project_id, created_at desc);

create index if not exists idx_download_records_file_created
  on public.download_records (file_id, created_at desc);

create index if not exists idx_download_records_requester
  on public.download_records (requester_user_id, created_at desc);

-- ============================================================================
-- 5. Strict Row-Level Security (RLS) Policies
-- ============================================================================
alter table public.project_download_settings enable row level security;
alter table public.file_download_settings enable row level security;
alter table public.payment_entitlements enable row level security;
alter table public.download_records enable row level security;

-- project_download_settings policies
drop policy if exists "pds_select_workspace_or_client" on public.project_download_settings;
create policy "pds_select_workspace_or_client"
  on public.project_download_settings for select
  using (
    public.has_workspace_access(workspace_id)
    or public.has_active_client_project_access(project_id)
  );

drop policy if exists "pds_insert_creator" on public.project_download_settings;
create policy "pds_insert_creator"
  on public.project_download_settings for insert
  with check (public.can_manage_workspace_files(workspace_id));

drop policy if exists "pds_update_creator" on public.project_download_settings;
create policy "pds_update_creator"
  on public.project_download_settings for update
  using (public.can_manage_workspace_files(workspace_id))
  with check (public.can_manage_workspace_files(workspace_id));

drop policy if exists "pds_delete_creator" on public.project_download_settings;
create policy "pds_delete_creator"
  on public.project_download_settings for delete
  using (public.can_manage_workspace_files(workspace_id));

-- file_download_settings policies
drop policy if exists "fds_select_workspace_or_client" on public.file_download_settings;
create policy "fds_select_workspace_or_client"
  on public.file_download_settings for select
  using (
    public.has_workspace_access(workspace_id)
    or public.has_active_client_project_access(project_id)
  );

drop policy if exists "fds_insert_creator" on public.file_download_settings;
create policy "fds_insert_creator"
  on public.file_download_settings for insert
  with check (public.can_manage_workspace_files(workspace_id));

drop policy if exists "fds_update_creator" on public.file_download_settings;
create policy "fds_update_creator"
  on public.file_download_settings for update
  using (public.can_manage_workspace_files(workspace_id))
  with check (public.can_manage_workspace_files(workspace_id));

drop policy if exists "fds_delete_creator" on public.file_download_settings;
create policy "fds_delete_creator"
  on public.file_download_settings for delete
  using (public.can_manage_workspace_files(workspace_id));

-- payment_entitlements policies:
-- Creators can inspect project entitlements; clients can read ONLY their own or project-wide status.
-- NO client write/insert/update policies: entitlements can ONLY be written by trusted server/service_role!
drop policy if exists "pe_select_workspace_or_client" on public.payment_entitlements;
create policy "pe_select_workspace_or_client"
  on public.payment_entitlements for select
  using (
    public.has_workspace_access(workspace_id)
    or (
      public.has_active_client_project_access(project_id)
      and (client_user_id is null or client_user_id = auth.uid())
    )
  );

-- download_records policies:
-- Creators see project download audit logs; authenticated clients see ONLY their own download history.
-- Inserts are executed by trusted backend endpoints (authenticated client or service_role).
drop policy if exists "dr_select_workspace_or_own_client" on public.download_records;
create policy "dr_select_workspace_or_own_client"
  on public.download_records for select
  using (
    public.has_workspace_access(workspace_id)
    or (
      requester_user_id = auth.uid()
      and public.has_active_client_project_access(project_id)
    )
  );

drop policy if exists "dr_insert_authenticated_actor" on public.download_records;
create policy "dr_insert_authenticated_actor"
  on public.download_records for insert
  with check (
    public.has_workspace_access(workspace_id)
    or (
      requester_user_id = auth.uid()
      and public.has_active_client_project_access(project_id)
    )
  );
