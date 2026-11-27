-- ============================================================================
-- CREOVIO — Phase 3: Supabase Storage & Zero-Loss Original File Delivery
-- Migration: 0003_phase3_supabase_storage_and_files.sql
-- Safe to execute in Supabase SQL Editor after 0001 & 0002 migrations.
-- ============================================================================

-- 1. Ensure Private Supabase Storage Bucket "creovio-files" (5 GB per-object limit)
insert into storage.buckets (id, name, public, file_size_limit)
values ('creovio-files', 'creovio-files', false, 5368709120)
on conflict (id) do update
  set public = false,
      file_size_limit = 5368709120;

-- 2. Project File Folders
create table if not exists public.file_folders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  parent_folder_id uuid references public.file_folders(id) on delete cascade,
  folder_name text not null check (char_length(trim(folder_name)) between 1 and 120),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_file_folders_unique_name
  on public.file_folders (
    project_id,
    coalesce(parent_folder_id, '00000000-0000-0000-0000-000000000000'::uuid),
    lower(trim(folder_name))
  );

create index if not exists idx_file_folders_project on public.file_folders(project_id);

drop trigger if exists trg_file_folders_updated_at on public.file_folders;
create trigger trg_file_folders_updated_at
  before update on public.file_folders
  for each row execute function public.set_updated_at();

-- 3. Extend project_files for Zero-Loss Original Delivery, Immutable Paths & Versioning
alter table public.project_files
  add column if not exists display_name text not null default '',
  add column if not exists storage_key text,
  add column if not exists bucket_name text not null default 'creovio-files',
  add column if not exists file_category text not null default 'other',
  add column if not exists storage_status text not null default 'stored'
    check (storage_status in ('pending', 'uploading', 'verifying', 'stored', 'failed', 'deleted')),
  add column if not exists is_original boolean not null default true,
  add column if not exists parent_file_id uuid references public.project_files(id) on delete set null,
  add column if not exists root_file_id uuid references public.project_files(id) on delete set null,
  add column if not exists version_number integer not null default 1 check (version_number >= 1),
  add column if not exists is_latest_version boolean not null default true,
  add column if not exists description text,
  add column if not exists folder_id uuid references public.file_folders(id) on delete set null,
  add column if not exists metadata_json jsonb not null default '{}'::jsonb,
  add column if not exists checksum_verified boolean not null default false,
  add column if not exists checksum_verified_at timestamptz,
  add column if not exists deleted_at timestamptz;

create unique index if not exists idx_project_files_storage_key_unique
  on public.project_files(storage_key)
  where storage_key is not null;

create index if not exists idx_project_files_workspace_status
  on public.project_files(workspace_id, storage_status, deleted_at);

create index if not exists idx_project_files_project_folder
  on public.project_files(project_id, folder_id, created_at desc);

create index if not exists idx_project_files_root_version
  on public.project_files(root_file_id, version_number desc);

-- 4. Upload Sessions (Standard Signed Upload + TUS Resumable Upload Tracking)
create table if not exists public.file_upload_sessions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  file_id uuid references public.project_files(id) on delete set null,
  storage_key text not null unique,
  bucket_name text not null default 'creovio-files',
  original_filename text not null,
  mime_type text not null,
  file_extension text not null,
  file_category text not null default 'other',
  expected_file_size bigint not null check (expected_file_size > 0),
  reserved_bytes bigint not null default 0 check (reserved_bytes >= 0),
  expected_checksum text not null,
  chunk_size_bytes integer not null default 6291456,
  total_chunks integer not null default 1 check (total_chunks >= 1),
  tus_upload_url text,
  tus_offset_bytes bigint not null default 0 check (tus_offset_bytes >= 0),
  upload_mode text not null default 'standard_signed'
    check (upload_mode in ('standard_signed', 'tus_resumable')),
  upload_status text not null default 'preparing'
    check (upload_status in ('preparing', 'uploading', 'paused', 'processing', 'verifying', 'completed', 'failed', 'cancelled', 'expired')),
  error_message text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_upload_sessions_workspace_status
  on public.file_upload_sessions(workspace_id, upload_status, expires_at);

create index if not exists idx_upload_sessions_user
  on public.file_upload_sessions(uploaded_by, project_id, created_at desc);

drop trigger if exists trg_file_upload_sessions_updated_at on public.file_upload_sessions;
create trigger trg_file_upload_sessions_updated_at
  before update on public.file_upload_sessions
  for each row execute function public.set_updated_at();

-- 5. Derived Assets (Strictly Separate Prefix from Original Binaries)
create table if not exists public.file_derivatives (
  id uuid primary key default gen_random_uuid(),
  original_file_id uuid not null references public.project_files(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  derivative_type text not null check (
    derivative_type in ('thumbnail', 'image_preview', 'video_poster', 'video_preview', 'pdf_preview')
  ),
  storage_key text not null unique,
  bucket_name text not null default 'creovio-files',
  mime_type text not null,
  file_size_bytes bigint not null default 0 check (file_size_bytes >= 0),
  processing_status text not null default 'ready' check (processing_status in ('pending', 'ready', 'failed')),
  created_at timestamptz not null default now()
);

create index if not exists idx_file_derivatives_original on public.file_derivatives(original_file_id);

-- 6. Secure Download Audit Log Foundation
create table if not exists public.file_download_logs (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.project_files(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  download_type text not null default 'original' check (download_type in ('original', 'preview')),
  downloaded_at timestamptz not null default now(),
  ip_hash text,
  user_agent_summary text
);

create index if not exists idx_file_download_logs_file on public.file_download_logs(file_id, downloaded_at desc);
create index if not exists idx_file_download_logs_workspace on public.file_download_logs(workspace_id, downloaded_at desc);

-- 7. Storage Quota Reservation & Accounting
alter table public.storage_usage
  add column if not exists reserved_bytes bigint not null default 0 check (reserved_bytes >= 0);

-- 8. Role-Aware Row Level Security Helpers
create or replace function public.can_manage_workspace_files(target_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select target_workspace_id is not null and (
    public.is_super_admin()
    or exists (
      select 1 from public.workspaces w
      where w.id = target_workspace_id and w.owner_id = auth.uid()
    )
    or exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id = target_workspace_id
        and wm.user_id = auth.uid()
        and wm.status = 'active'
        and wm.role in ('owner', 'admin', 'editor')
    )
  );
$$;

-- Safe parser for storage.objects path: workspaces/<workspace_uuid>/projects/<project_uuid>/...
create or replace function public.extract_storage_workspace_id(object_name text)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  parts text[];
begin
  parts := string_to_array(coalesce(object_name, ''), '/');
  if array_length(parts, 1) < 4 then
    return null;
  end if;
  if parts[1] <> 'workspaces' or parts[3] <> 'projects' then
    return null;
  end if;
  if parts[2] !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return null;
  end if;
  return parts[2]::uuid;
end;
$$;

alter table public.file_folders enable row level security;
alter table public.file_upload_sessions enable row level security;
alter table public.file_derivatives enable row level security;
alter table public.file_download_logs enable row level security;

-- Tighten project_files policies (clients never directly read creator storage rows; only workspace members/owners)
drop policy if exists "files_select" on public.project_files;
drop policy if exists "files_write" on public.project_files;
drop policy if exists "files_select_workspace_members" on public.project_files;
drop policy if exists "files_insert_managers" on public.project_files;
drop policy if exists "files_update_managers" on public.project_files;
drop policy if exists "files_delete_managers" on public.project_files;

create policy "files_select_workspace_members" on public.project_files
  for select
  using (public.has_workspace_access(workspace_id));

create policy "files_insert_managers" on public.project_files
  for insert
  with check (public.can_manage_workspace_files(workspace_id));

create policy "files_update_managers" on public.project_files
  for update
  using (public.can_manage_workspace_files(workspace_id))
  with check (public.can_manage_workspace_files(workspace_id));

create policy "files_delete_managers" on public.project_files
  for delete
  using (public.can_manage_workspace_files(workspace_id));

-- file_folders policies
drop policy if exists "file_folders_select" on public.file_folders;
drop policy if exists "file_folders_manage" on public.file_folders;

create policy "file_folders_select" on public.file_folders
  for select
  using (public.has_workspace_access(workspace_id));

create policy "file_folders_manage" on public.file_folders
  for all
  using (public.can_manage_workspace_files(workspace_id))
  with check (public.can_manage_workspace_files(workspace_id));

-- file_upload_sessions policies
drop policy if exists "upload_sessions_select" on public.file_upload_sessions;
drop policy if exists "upload_sessions_manage" on public.file_upload_sessions;

create policy "upload_sessions_select" on public.file_upload_sessions
  for select
  using (
    uploaded_by = auth.uid()
    or exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.owner_id = auth.uid()
    )
    or public.is_super_admin()
  );

create policy "upload_sessions_manage" on public.file_upload_sessions
  for all
  using (
    public.can_manage_workspace_files(workspace_id)
    and (
      uploaded_by = auth.uid()
      or exists (
        select 1 from public.workspaces w
        where w.id = workspace_id and w.owner_id = auth.uid()
      )
    )
  )
  with check (public.can_manage_workspace_files(workspace_id) and uploaded_by = auth.uid());

-- file_derivatives policies
drop policy if exists "file_derivatives_select" on public.file_derivatives;
drop policy if exists "file_derivatives_manage" on public.file_derivatives;

create policy "file_derivatives_select" on public.file_derivatives
  for select
  using (public.has_workspace_access(workspace_id));

create policy "file_derivatives_manage" on public.file_derivatives
  for all
  using (public.can_manage_workspace_files(workspace_id))
  with check (public.can_manage_workspace_files(workspace_id));

-- file_download_logs policies
drop policy if exists "file_download_logs_select" on public.file_download_logs;
drop policy if exists "file_download_logs_insert" on public.file_download_logs;

create policy "file_download_logs_select" on public.file_download_logs
  for select
  using (public.has_workspace_access(workspace_id));

create policy "file_download_logs_insert" on public.file_download_logs
  for insert
  with check (public.has_workspace_access(workspace_id));

-- 9. Supabase Storage RLS Policies on storage.objects (Bucket: creovio-files)
-- Prevents unauthorized users from reading, uploading, overwriting, or guessing paths.
drop policy if exists "creovio_storage_select" on storage.objects;
drop policy if exists "creovio_storage_insert" on storage.objects;
drop policy if exists "creovio_storage_update" on storage.objects;
drop policy if exists "creovio_storage_delete" on storage.objects;

create policy "creovio_storage_select" on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'creovio-files'
    and public.has_workspace_access(public.extract_storage_workspace_id(name))
  );

create policy "creovio_storage_insert" on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'creovio-files'
    and public.can_manage_workspace_files(public.extract_storage_workspace_id(name))
  );

create policy "creovio_storage_update" on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'creovio-files'
    and public.can_manage_workspace_files(public.extract_storage_workspace_id(name))
  )
  with check (
    bucket_id = 'creovio-files'
    and public.can_manage_workspace_files(public.extract_storage_workspace_id(name))
  );

create policy "creovio_storage_delete" on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'creovio-files'
    and public.can_manage_workspace_files(public.extract_storage_workspace_id(name))
  );

-- 10. Onboarding & Storage Usage RLS Policies (enables user-JWT RLS operations cleanly)
drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert
  to authenticated
  with check (id = auth.uid());

drop policy if exists "subscriptions_insert_owner" on public.subscriptions;
create policy "subscriptions_insert_owner" on public.subscriptions
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.owner_id = auth.uid()
    )
  );

drop policy if exists "storage_usage_manage" on public.storage_usage;
create policy "storage_usage_manage" on public.storage_usage
  for all
  to authenticated
  using (public.can_manage_workspace_files(workspace_id))
  with check (public.can_manage_workspace_files(workspace_id));

