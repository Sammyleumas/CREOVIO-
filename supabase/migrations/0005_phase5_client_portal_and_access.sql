-- ============================================================================
-- CREOVIO — Phase 5: Client Experience, Client Portal & Project Access System
-- Migration: 0005_phase5_client_portal_and_access.sql
-- Safe to execute in Supabase SQL Editor after 0001–0004 migrations.
-- Does NOT modify or drop existing data.
-- ============================================================================

-- 1. Client-Visible Project Information Fields (separated from internal creator notes)
alter table public.projects
  add column if not exists client_scope_summary text,
  add column if not exists client_instructions text,
  add column if not exists client_visible_notes text;

-- 2. Update Auth Signup Profile Trigger to honor role metadata ('client' vs 'creator')
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_role text;
  resolved_role user_role := 'creator';
begin
  requested_role := lower(coalesce(new.raw_user_meta_data ->> 'role', 'creator'));
  if requested_role = 'client' then
    resolved_role := 'client';
  end if;

  insert into public.profiles (id, email, full_name, avatar_url, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.raw_user_meta_data ->> 'avatar_url',
    resolved_role
  )
  on conflict (id) do nothing;

  if resolved_role = 'client' then
    insert into public.client_profiles (user_id, full_name, email)
    values (
      new.id,
      coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(coalesce(new.email, 'client'), '@', 1)),
      lower(coalesce(new.email, ''))
    )
    on conflict (user_id) do nothing;
  end if;

  return new;
end;
$$;

-- 3. client_profiles (Dedicated profile record for authenticated clients)
create table if not exists public.client_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  full_name text not null default '',
  email text not null,
  company_name text,
  phone text,
  avatar_path text,
  preferences_json jsonb not null default '{"emailNotifications": true, "portalDensity": "editorial"}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_client_profiles_lower_email
  on public.client_profiles (lower(email));

drop trigger if exists trg_client_profiles_updated_at on public.client_profiles;
create trigger trg_client_profiles_updated_at
  before update on public.client_profiles
  for each row execute function public.set_updated_at();

-- 4. project_client_access (Explicit multi-creator, multi-project authorization)
create table if not exists public.project_client_access (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  client_user_id uuid not null references public.profiles(id) on delete cascade,
  client_record_id uuid references public.clients(id) on delete set null,
  access_type text not null default 'client' check (access_type in ('authenticated', 'viewer', 'client')),
  access_status text not null default 'active' check (access_status in ('active', 'revoked')),
  granted_by uuid references public.profiles(id) on delete set null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_project_client_access_active_unique
  on public.project_client_access (project_id, client_user_id)
  where access_status = 'active';

create index if not exists idx_project_client_access_user_status
  on public.project_client_access (client_user_id, access_status);

create index if not exists idx_project_client_access_project_status
  on public.project_client_access (project_id, access_status);

drop trigger if exists trg_project_client_access_updated_at on public.project_client_access;
create trigger trg_project_client_access_updated_at
  before update on public.project_client_access
  for each row execute function public.set_updated_at();

-- 5. project_invitations (Token-hashed single-use / expirable client project invites)
create table if not exists public.project_invitations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  client_record_id uuid references public.clients(id) on delete set null,
  recipient_name text,
  recipient_email text not null,
  invitation_type text not null default 'authenticated' check (invitation_type in ('authenticated', 'guest')),
  invitation_token_hash text not null unique,
  invitation_status text not null default 'pending' check (invitation_status in ('pending', 'accepted', 'expired', 'revoked', 'declined')),
  message text,
  invited_by uuid references public.profiles(id) on delete set null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_project_invitations_project_status
  on public.project_invitations (project_id, invitation_status, created_at desc);

create index if not exists idx_project_invitations_lower_email
  on public.project_invitations (lower(recipient_email), invitation_status);

drop trigger if exists trg_project_invitations_updated_at on public.project_invitations;
create trigger trg_project_invitations_updated_at
  before update on public.project_invitations
  for each row execute function public.set_updated_at();

-- 6. project_guest_access (Cryptographically random hashed-token guest links + optional password/email)
create table if not exists public.project_guest_access (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  label text not null default 'Client Guest Link',
  token_hash text not null unique,
  password_hash text,
  require_email_verification boolean not null default false,
  guest_email text,
  guest_verified_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_project_guest_access_project
  on public.project_guest_access (project_id, created_at desc);

drop trigger if exists trg_project_guest_access_updated_at on public.project_guest_access;
create trigger trg_project_guest_access_updated_at
  before update on public.project_guest_access
  for each row execute function public.set_updated_at();

-- 7. project_client_visible_files (Explicit per-file visibility & download gating for clients)
create table if not exists public.project_client_visible_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  file_id uuid not null references public.project_files(id) on delete cascade,
  visibility_status text not null default 'preview_only' check (visibility_status in ('preview_only', 'downloadable', 'hidden')),
  added_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, file_id)
);

create index if not exists idx_client_visible_files_project_status
  on public.project_client_visible_files (project_id, visibility_status);

drop trigger if exists trg_project_client_visible_files_updated_at on public.project_client_visible_files;
create trigger trg_project_client_visible_files_updated_at
  before update on public.project_client_visible_files
  for each row execute function public.set_updated_at();

-- 8. client_notifications (In-app client portal notifications)
create table if not exists public.client_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  recipient_email text,
  project_id uuid references public.projects(id) on delete cascade,
  workspace_id uuid references public.workspaces(id) on delete cascade,
  notification_type text not null check (notification_type in (
    'new_invitation',
    'invitation_accepted',
    'project_shared',
    'project_updated',
    'new_deliverable',
    'access_revoked',
    'guest_expiring_soon'
  )),
  title text not null,
  description text not null,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_client_notifications_user_read
  on public.client_notifications (user_id, is_read, created_at desc);

create index if not exists idx_client_notifications_email
  on public.client_notifications (lower(recipient_email), created_at desc);

-- 9. client_access_logs (Client & Guest access audit trail)
create table if not exists public.client_access_logs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  client_user_id uuid references public.profiles(id) on delete set null,
  guest_access_id uuid references public.project_guest_access(id) on delete set null,
  access_action text not null,
  accessed_at timestamptz not null default now(),
  metadata_json jsonb not null default '{}'::jsonb
);

create index if not exists idx_client_access_logs_project_time
  on public.client_access_logs (project_id, accessed_at desc);

-- 10. Authorization Helper Functions
create or replace function public.has_active_client_project_access(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.project_client_access pca
    where pca.project_id = target_project_id
      and pca.client_user_id = auth.uid()
      and pca.access_status = 'active'
  );
$$;

-- Extend is_project_client helper seamlessly so Phase 1–4 policies honoring is_project_client also recognize Phase 5 project_client_access
create or replace function public.is_project_client(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.project_client_access pca
    where pca.project_id = target_project_id
      and pca.client_user_id = auth.uid()
      and pca.access_status = 'active'
  )
  or exists (
    select 1
    from public.projects p
    join public.client_memberships cm on cm.client_id = p.client_id
    where p.id = target_project_id and cm.user_id = auth.uid()
  );
$$;

-- 11. Enable Row Level Security & Define Strict Policies
alter table public.client_profiles enable row level security;
alter table public.project_client_access enable row level security;
alter table public.project_invitations enable row level security;
alter table public.project_guest_access enable row level security;
alter table public.project_client_visible_files enable row level security;
alter table public.client_notifications enable row level security;
alter table public.client_access_logs enable row level security;

-- client_profiles: own profile only (or super_admin)
drop policy if exists "client_profiles_select_own" on public.client_profiles;
drop policy if exists "client_profiles_insert_own" on public.client_profiles;
drop policy if exists "client_profiles_update_own" on public.client_profiles;

create policy "client_profiles_select_own" on public.client_profiles
  for select using (user_id = auth.uid() or public.is_super_admin());

create policy "client_profiles_insert_own" on public.client_profiles
  for insert with check (user_id = auth.uid());

create policy "client_profiles_update_own" on public.client_profiles
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- project_client_access: clients read own grants; workspace managers manage project grants
drop policy if exists "project_client_access_select" on public.project_client_access;
drop policy if exists "project_client_access_manage" on public.project_client_access;

create policy "project_client_access_select" on public.project_client_access
  for select using (
    client_user_id = auth.uid()
    or public.has_workspace_access(workspace_id)
  );

create policy "project_client_access_manage" on public.project_client_access
  for all
  using (public.can_manage_workspace_files(workspace_id))
  with check (public.can_manage_workspace_files(workspace_id));

-- project_invitations: workspace members view/manage; invited authenticated user matching verified email can view pending invite metadata (never hashes via public API)
drop policy if exists "project_invitations_workspace_manage" on public.project_invitations;
drop policy if exists "project_invitations_recipient_select" on public.project_invitations;

create policy "project_invitations_workspace_manage" on public.project_invitations
  for all
  using (public.has_workspace_access(workspace_id))
  with check (public.can_manage_workspace_files(workspace_id));

create policy "project_invitations_recipient_select" on public.project_invitations
  for select using (
    lower(recipient_email) = lower(coalesce((select email from public.profiles where id = auth.uid()), ''))
  );

-- project_guest_access: ONLY workspace managers/members (never exposed publicly via direct table select!)
drop policy if exists "project_guest_access_workspace_manage" on public.project_guest_access;

create policy "project_guest_access_workspace_manage" on public.project_guest_access
  for all
  using (public.has_workspace_access(workspace_id))
  with check (public.can_manage_workspace_files(workspace_id));

-- project_client_visible_files: workspace manages; active clients see only non-hidden entries for authorized projects
drop policy if exists "client_visible_files_select" on public.project_client_visible_files;
drop policy if exists "client_visible_files_manage" on public.project_client_visible_files;

create policy "client_visible_files_select" on public.project_client_visible_files
  for select using (
    public.has_workspace_access(workspace_id)
    or (
      visibility_status in ('preview_only', 'downloadable')
      and public.has_active_client_project_access(project_id)
    )
  );

create policy "client_visible_files_manage" on public.project_client_visible_files
  for all
  using (public.can_manage_workspace_files(workspace_id))
  with check (public.can_manage_workspace_files(workspace_id));

-- client_notifications: clients read/update own notifications; workspace managers can insert project notifications
drop policy if exists "client_notifications_own_select" on public.client_notifications;
drop policy if exists "client_notifications_own_update" on public.client_notifications;
drop policy if exists "client_notifications_workspace_insert" on public.client_notifications;

create policy "client_notifications_own_select" on public.client_notifications
  for select using (
    user_id = auth.uid()
    or lower(coalesce(recipient_email, '')) = lower(coalesce((select email from public.profiles where id = auth.uid()), ''))
  );

create policy "client_notifications_own_update" on public.client_notifications
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "client_notifications_workspace_insert" on public.client_notifications
  for insert with check (
    workspace_id is not null and public.can_manage_workspace_files(workspace_id)
  );

-- client_access_logs: workspace views all logs for project; clients view only their own log entries
drop policy if exists "client_access_logs_select" on public.client_access_logs;

create policy "client_access_logs_select" on public.client_access_logs
  for select using (
    public.has_workspace_access(workspace_id)
    or client_user_id = auth.uid()
  );

-- Workspaces limited client read policy (so authenticated client portal can display Studio name, logo, and public contact email ONLY for projects they have active access to)
drop policy if exists "workspaces_select_client_project" on public.workspaces;
create policy "workspaces_select_client_project" on public.workspaces
  for select using (
    exists (
      select 1 from public.project_client_access pca
      where pca.workspace_id = id
        and pca.client_user_id = auth.uid()
        and pca.access_status = 'active'
    )
  );

-- Allow clients with active project access to read ONLY explicitly released project_files metadata
drop policy if exists "files_select_client_released" on public.project_files;
create policy "files_select_client_released" on public.project_files
  for select using (
    deleted_at is null
    and storage_status = 'stored'
    and public.has_active_client_project_access(project_id)
    and exists (
      select 1 from public.project_client_visible_files pcvf
      where pcvf.file_id = id
        and pcvf.project_id = project_id
        and pcvf.visibility_status in ('preview_only', 'downloadable')
    )
  );
