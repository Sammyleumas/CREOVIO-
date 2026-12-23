-- =============================================================================
-- Migration 0013: Client Favorites & Proofing Selects
-- Adds workspace-scoped proofing settings, client selection sessions, and
-- selected deliverable items (with optional short notes) for both guest-token
-- and public-slug share links.
-- =============================================================================

-- 1) Project-level proofing settings
create table if not exists public.project_selection_settings (
  project_id uuid primary key references public.projects(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  selection_enabled boolean not null default true,
  max_selects integer null check (max_selects is null or max_selects > 0),
  allow_notes boolean not null default true,
  updated_by uuid null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_project_selection_settings_workspace_id
  on public.project_selection_settings(workspace_id);

-- 2) Client selection sessions (one per share link target)
create table if not exists public.client_selection_sessions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  share_source text not null check (share_source in ('guest_token', 'slug')),
  session_key text not null check (char_length(trim(session_key)) > 0),
  client_label text null check (client_label is null or char_length(client_label) <= 120),
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted')),
  submitted_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, share_source, session_key)
);

create index if not exists idx_client_selection_sessions_project_id
  on public.client_selection_sessions(project_id);

create index if not exists idx_client_selection_sessions_workspace_id
  on public.client_selection_sessions(workspace_id);

-- 3) Individual selected deliverable items
create table if not exists public.client_selection_items (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.client_selection_sessions(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  file_id uuid not null references public.project_files(id) on delete cascade,
  note text null check (note is null or char_length(note) <= 500),
  selected_at timestamptz not null default now(),
  unique (session_id, file_id)
);

create index if not exists idx_client_selection_items_project_id
  on public.client_selection_items(project_id);

create index if not exists idx_client_selection_items_session_id
  on public.client_selection_items(session_id);

create index if not exists idx_client_selection_items_file_id
  on public.client_selection_items(file_id);

-- 4) Enable Row Level Security (public guest/slug writes go strictly through server-side admin routes)
alter table public.project_selection_settings enable row level security;
alter table public.client_selection_sessions enable row level security;
alter table public.client_selection_items enable row level security;

-- Workspace member read policies
drop policy if exists "project_selection_settings_select_workspace" on public.project_selection_settings;
create policy "project_selection_settings_select_workspace"
  on public.project_selection_settings
  for select
  using (public.has_workspace_access(workspace_id));

drop policy if exists "client_selection_sessions_select_workspace" on public.client_selection_sessions;
create policy "client_selection_sessions_select_workspace"
  on public.client_selection_sessions
  for select
  using (public.has_workspace_access(workspace_id));

drop policy if exists "client_selection_items_select_workspace" on public.client_selection_items;
create policy "client_selection_items_select_workspace"
  on public.client_selection_items
  for select
  using (
    exists (
      select 1
      from public.client_selection_sessions s
      where s.id = client_selection_items.session_id
        and public.has_workspace_access(s.workspace_id)
    )
  );

-- Workspace manager write policies
drop policy if exists "project_selection_settings_write_workspace" on public.project_selection_settings;
create policy "project_selection_settings_write_workspace"
  on public.project_selection_settings
  for all
  using (public.can_manage_workspace_files(workspace_id))
  with check (public.can_manage_workspace_files(workspace_id));

drop policy if exists "client_selection_sessions_write_workspace" on public.client_selection_sessions;
create policy "client_selection_sessions_write_workspace"
  on public.client_selection_sessions
  for all
  using (public.can_manage_workspace_files(workspace_id))
  with check (public.can_manage_workspace_files(workspace_id));

drop policy if exists "client_selection_items_write_workspace" on public.client_selection_items;
create policy "client_selection_items_write_workspace"
  on public.client_selection_items
  for all
  using (
    exists (
      select 1
      from public.client_selection_sessions s
      where s.id = client_selection_items.session_id
        and public.can_manage_workspace_files(s.workspace_id)
    )
  )
  with check (
    exists (
      select 1
      from public.client_selection_sessions s
      where s.id = client_selection_items.session_id
        and public.can_manage_workspace_files(s.workspace_id)
    )
  );

-- Ask PostgREST to reload schema cache
notify pgrst, 'reload schema';
