-- ============================================================================
-- CREOVIO — Phase 8: Advanced Analytics, Team Collaboration,
--            Workspace Management, Activity Monitoring & Notifications
-- Migration: 0008_phase8_analytics_team_notifications.sql
-- Safe & idempotent to run in Supabase SQL Editor after 0001–0007 migrations.
-- ============================================================================

-- 1. Extend workspace_members to 5-role RBAC & member lifecycle timestamps
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.workspace_members'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%role%'
  loop
    execute format('alter table public.workspace_members drop constraint if exists %I', c.conname);
  end loop;
end $$;

alter table public.workspace_members
  add column if not exists joined_at timestamptz,
  add column if not exists last_active_at timestamptz,
  add column if not exists default_assignment_role text not null default 'editor';

do $$ begin
  alter table public.workspace_members
    add constraint workspace_members_role_check
    check (role in ('owner', 'admin', 'project_manager', 'editor', 'viewer'));
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.workspace_members
    add constraint workspace_members_default_assignment_role_check
    check (default_assignment_role in ('project_manager', 'editor', 'viewer'));
exception when duplicate_object then null; end $$;

create index if not exists idx_workspace_members_workspace_status
  on public.workspace_members (workspace_id, status, role);

create index if not exists idx_workspace_members_lower_email
  on public.workspace_members (workspace_id, lower(invited_email));

update public.workspace_members
set joined_at = coalesce(joined_at, updated_at, created_at)
where status = 'active' and joined_at is null;

-- 2. Extend workspaces for default project preferences & team governance policies
alter table public.workspaces
  add column if not exists default_project_settings jsonb not null default '{
    "default_visibility": "private",
    "default_revision_limit": 3,
    "default_download_permission_mode": "approval_required",
    "default_template_category": "photography",
    "notify_client_on_share": true
  }'::jsonb,
  add column if not exists team_settings jsonb not null default '{
    "require_assignment_for_members": true,
    "allow_managers_to_invite_clients": true,
    "allow_editors_to_publish_websites": true,
    "invitation_expiry_days": 7
  }'::jsonb;

-- 3. workspace_invitations (SHA-256 token-hashed team invitations)
create table if not exists public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  invited_email text not null,
  invited_name text,
  assigned_role text not null default 'editor' check (
    assigned_role in ('admin', 'project_manager', 'editor', 'viewer')
  ),
  assigned_project_ids uuid[] not null default '{}',
  invitation_token_hash text not null unique,
  invitation_message text,
  status text not null default 'pending' check (
    status in ('pending', 'accepted', 'expired', 'revoked')
  ),
  invited_by uuid references public.profiles(id) on delete set null,
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  accepted_by uuid references public.profiles(id) on delete set null,
  revoked_at timestamptz,
  revoked_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_workspace_invitations_pending_email
  on public.workspace_invitations (workspace_id, lower(invited_email))
  where status = 'pending';

create index if not exists idx_workspace_invitations_workspace_status
  on public.workspace_invitations (workspace_id, status, created_at desc);

create index if not exists idx_workspace_invitations_token_hash
  on public.workspace_invitations (invitation_token_hash);

drop trigger if exists trg_workspace_invitations_updated_at on public.workspace_invitations;
create trigger trg_workspace_invitations_updated_at
  before update on public.workspace_invitations
  for each row execute function public.set_updated_at();

-- 4. project_team_assignments (Relational per-project assignments & project roles)
create table if not exists public.project_team_assignments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  assigned_by uuid references public.profiles(id) on delete set null,
  assignment_role text not null default 'editor' check (
    assignment_role in ('project_manager', 'editor', 'viewer')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, user_id)
);

create index if not exists idx_project_team_assignments_workspace_user
  on public.project_team_assignments (workspace_id, user_id);

create index if not exists idx_project_team_assignments_project_role
  on public.project_team_assignments (project_id, assignment_role);

drop trigger if exists trg_project_team_assignments_updated_at on public.project_team_assignments;
create trigger trg_project_team_assignments_updated_at
  before update on public.project_team_assignments
  for each row execute function public.set_updated_at();

-- Safely backfill project_team_assignments from legacy projects.assigned_member_ids
-- Resolves either direct profile/user UUIDs OR legacy workspace_members.id -> user_id
insert into public.project_team_assignments (
  project_id,
  workspace_id,
  user_id,
  assigned_by,
  assignment_role
)
select distinct
  p.id as project_id,
  p.workspace_id,
  coalesce(wm_by_id.user_id, wm_by_user.user_id) as resolved_user_id,
  p.created_by,
  case
    when coalesce(wm_by_id.role, wm_by_user.role) = 'project_manager' then 'project_manager'
    when coalesce(wm_by_id.role, wm_by_user.role) = 'viewer' then 'viewer'
    else 'editor'
  end as assignment_role
from public.projects p
cross join lateral unnest(coalesce(p.assigned_member_ids, '{}')) as raw_id
left join public.workspace_members wm_by_id
  on wm_by_id.id = raw_id and wm_by_id.workspace_id = p.workspace_id and wm_by_id.status = 'active'
left join public.workspace_members wm_by_user
  on wm_by_user.user_id = raw_id and wm_by_user.workspace_id = p.workspace_id and wm_by_user.status = 'active'
where coalesce(wm_by_id.user_id, wm_by_user.user_id) is not null
on conflict (project_id, user_id) do nothing;

-- Sync normalized user_id array back onto projects.assigned_member_ids cleanly
update public.projects p
set assigned_member_ids = coalesce((
  select array_agg(pta.user_id order by pta.created_at asc)
  from public.project_team_assignments pta
  where pta.project_id = p.id
), '{}')
where exists (
  select 1 from public.project_team_assignments pta where pta.project_id = p.id
);

-- 5. Extend analytics_events for real multi-dimensional analytics & deduplication
alter table public.analytics_events
  add column if not exists actor_user_id uuid references public.profiles(id) on delete set null,
  add column if not exists actor_role text,
  add column if not exists is_internal_preview boolean not null default false,
  add column if not exists resource_type text,
  add column if not exists resource_id text,
  add column if not exists client_id uuid references public.clients(id) on delete set null,
  add column if not exists guest_access_id uuid references public.project_guest_access(id) on delete set null,
  add column if not exists dedupe_key text;

create index if not exists idx_analytics_events_workspace_created
  on public.analytics_events (workspace_id, created_at desc);

create index if not exists idx_analytics_events_workspace_type_created
  on public.analytics_events (workspace_id, event_type, created_at desc);

create index if not exists idx_analytics_events_project_type_created
  on public.analytics_events (project_id, event_type, created_at desc);

create unique index if not exists idx_analytics_events_dedupe_key
  on public.analytics_events (dedupe_key)
  where dedupe_key is not null;

-- 6. Extend project_activity for Workspace-Level & Project-Level Audit Monitoring
alter table public.project_activity
  alter column project_id drop not null;

alter table public.project_activity
  add column if not exists related_file_id uuid references public.project_files(id) on delete set null,
  add column if not exists is_client_visible boolean not null default true,
  add column if not exists event_category text not null default 'project',
  add column if not exists resource_type text,
  add column if not exists resource_id text;

do $$ begin
  alter table public.project_activity
    add constraint project_activity_category_check
    check (event_category in ('project', 'file', 'collaboration', 'team', 'client', 'security', 'settings'));
exception when duplicate_object then null; end $$;

create index if not exists idx_project_activity_workspace_category_created
  on public.project_activity (workspace_id, event_category, created_at desc);

create index if not exists idx_project_activity_workspace_actor_created
  on public.project_activity (workspace_id, actor_user_id, created_at desc);

-- 7. Extend notifications & client_notifications cleanly (No duplicate parallel system)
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

-- Expand client_notifications constraint safely so Phase 6 & Phase 8 collaboration/delivery notifications always persist
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.client_notifications'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%notification_type%'
  loop
    execute format('alter table public.client_notifications drop constraint if exists %I', c.conname);
  end loop;
end $$;

alter table public.client_notifications
  add column if not exists related_file_id uuid references public.project_files(id) on delete set null,
  add column if not exists action_url text,
  add column if not exists category text not null default 'collaboration',
  add column if not exists dismissed_at timestamptz,
  add column if not exists metadata jsonb not null default '{}'::jsonb,
  add column if not exists dedupe_key text;

do $$ begin
  alter table public.client_notifications
    add constraint client_notifications_notification_type_check
    check (notification_type in (
      'new_invitation',
      'invitation_accepted',
      'project_shared',
      'project_updated',
      'new_deliverable',
      'access_revoked',
      'guest_expiring_soon',
      'new_message',
      'file_comment_added',
      'image_annotation_added',
      'video_comment_added',
      'revision_requested',
      'revision_status_updated',
      'approval_requested',
      'deliverable_approved',
      'deliverable_changes_requested',
      'download_permission_updated',
      'deadline_reminder'
    ));
exception when duplicate_object then null; end $$;

create index if not exists idx_client_notifications_user_dismissed
  on public.client_notifications (user_id, dismissed_at, is_read, created_at desc);

create unique index if not exists idx_client_notifications_user_dedupe
  on public.client_notifications (user_id, dedupe_key)
  where user_id is not null and dedupe_key is not null;

-- 8. notification_preferences (Per-user channel & category notification preferences)
create table if not exists public.notification_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  workspace_id uuid references public.workspaces(id) on delete cascade,
  email_enabled boolean not null default true,
  in_app_enabled boolean not null default true,
  category_preferences jsonb not null default '{
    "project": {"email": true, "in_app": true},
    "file": {"email": true, "in_app": true},
    "collaboration": {"email": true, "in_app": true},
    "team": {"email": true, "in_app": true},
    "client": {"email": true, "in_app": true},
    "security": {"email": true, "in_app": true}
  }'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_notification_preferences_updated_at on public.notification_preferences;
create trigger trg_notification_preferences_updated_at
  before update on public.notification_preferences
  for each row execute function public.set_updated_at();

-- 9. email_notification_logs (Audit log for transactional email dispatch attempts)
create table if not exists public.email_notification_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  workspace_id uuid references public.workspaces(id) on delete cascade,
  recipient_email text not null,
  notification_type text not null,
  subject text not null,
  delivery_status text not null check (
    delivery_status in ('sent', 'failed', 'skipped_unconfigured', 'skipped_preference')
  ),
  provider_name text not null default 'none',
  provider_reference text,
  error_message text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_email_notification_logs_workspace_created
  on public.email_notification_logs (workspace_id, created_at desc);

create index if not exists idx_email_notification_logs_user_created
  on public.email_notification_logs (user_id, created_at desc);

-- ============================================================================
-- 10. RBAC & Project-Assignment Helper Functions
-- ============================================================================

create or replace function public.get_workspace_member_role(target_workspace_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.is_super_admin() then 'super_admin'
    when exists (
      select 1 from public.workspaces w
      where w.id = target_workspace_id and w.owner_id = auth.uid()
    ) then 'owner'
    else (
      select wm.role
      from public.workspace_members wm
      where wm.workspace_id = target_workspace_id
        and wm.user_id = auth.uid()
        and wm.status = 'active'
      limit 1
    )
  end;
$$;

create or replace function public.can_manage_workspace_team(target_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.get_workspace_member_role(target_workspace_id) in ('super_admin', 'owner', 'admin');
$$;

create or replace function public.has_project_access(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.projects p
    where p.id = target_project_id
      and (
        public.get_workspace_member_role(p.workspace_id) in ('super_admin', 'owner', 'admin')
        or (
          public.get_workspace_member_role(p.workspace_id) in ('project_manager', 'editor', 'viewer')
          and (
            auth.uid() = any(coalesce(p.assigned_member_ids, '{}'))
            or exists (
              select 1 from public.project_team_assignments pta
              where pta.project_id = p.id and pta.user_id = auth.uid()
            )
          )
        )
        or public.is_project_client(p.id)
      )
  );
$$;

create or replace function public.can_edit_project(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.projects p
    where p.id = target_project_id
      and (
        public.get_workspace_member_role(p.workspace_id) in ('super_admin', 'owner', 'admin')
        or (
          public.get_workspace_member_role(p.workspace_id) in ('project_manager', 'editor')
          and (
            (
              exists (
                select 1 from public.project_team_assignments pta
                where pta.project_id = p.id
                  and pta.user_id = auth.uid()
                  and pta.assignment_role in ('project_manager', 'editor')
              )
            )
            or (
              auth.uid() = any(coalesce(p.assigned_member_ids, '{}'))
              and not exists (
                select 1 from public.project_team_assignments pta
                where pta.project_id = p.id
                  and pta.user_id = auth.uid()
                  and pta.assignment_role = 'viewer'
              )
            )
          )
        )
      )
  );
$$;

create or replace function public.can_manage_project(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.projects p
    where p.id = target_project_id
      and (
        public.get_workspace_member_role(p.workspace_id) in ('super_admin', 'owner', 'admin')
        or (
          public.get_workspace_member_role(p.workspace_id) = 'project_manager'
          and (
            auth.uid() = any(coalesce(p.assigned_member_ids, '{}'))
            or exists (
              select 1 from public.project_team_assignments pta
              where pta.project_id = p.id
                and pta.user_id = auth.uid()
                and pta.assignment_role = 'project_manager'
            )
          )
        )
      )
  );
$$;

create or replace function public.can_manage_workspace_files(target_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select target_workspace_id is not null and (
    public.get_workspace_member_role(target_workspace_id) in (
      'super_admin',
      'owner',
      'admin',
      'project_manager',
      'editor'
    )
  );
$$;

create or replace function public.can_collaborate_on_project(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_project_access(target_project_id)
    or public.has_active_client_project_access(target_project_id);
$$;

create or replace function public.can_access_project_file_collaboration(target_project_id uuid, target_file_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.projects p
    where p.id = target_project_id
      and (
        (
          public.has_project_access(p.id)
          and exists (
            select 1 from public.project_files pf
            where pf.id = target_file_id and pf.project_id = target_project_id and pf.deleted_at is null
          )
        )
        or (
          public.has_active_client_project_access(p.id)
          and exists (
            select 1
            from public.project_files pf
            left join public.project_client_visible_files pcvf
              on pcvf.project_id = target_project_id
              and pcvf.visibility_status in ('preview_only', 'downloadable')
              and (
                pcvf.file_id = pf.id
                or exists (
                  select 1 from public.project_files pf2
                  where pf2.id = pcvf.file_id
                    and pf2.root_file_id is not null
                    and pf2.root_file_id = pf.root_file_id
                )
              )
            where pf.id = target_file_id
              and pf.project_id = target_project_id
              and pf.deleted_at is null
              and pcvf.id is not null
          )
        )
      )
  );
$$;

-- ============================================================================
-- 11. Tighten & Extend Row Level Security (RLS) Policies
-- ============================================================================

alter table public.workspace_invitations enable row level security;
alter table public.project_team_assignments enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.email_notification_logs enable row level security;

-- workspaces: owners & admins can update workspace details (app enforces owner-only ownership/delete/admin controls)
drop policy if exists "workspaces_update_owner" on public.workspaces;
create policy "workspaces_update_owner" on public.workspaces
  for update using (public.can_manage_workspace_team(id))
  with check (public.can_manage_workspace_team(id));

-- workspace_members: owner & admin manage team; members read their workspace roster
drop policy if exists "workspace_members_select" on public.workspace_members;
drop policy if exists "workspace_members_manage" on public.workspace_members;

create policy "workspace_members_select" on public.workspace_members
  for select using (
    public.has_workspace_access(workspace_id)
    or user_id = auth.uid()
  );

create policy "workspace_members_manage" on public.workspace_members
  for all
  using (public.can_manage_workspace_team(workspace_id))
  with check (public.can_manage_workspace_team(workspace_id));

-- workspace_invitations: owner & admin manage; invited user can view invitations addressed to their email
drop policy if exists "workspace_invitations_select" on public.workspace_invitations;
drop policy if exists "workspace_invitations_manage" on public.workspace_invitations;

create policy "workspace_invitations_select" on public.workspace_invitations
  for select using (
    public.can_manage_workspace_team(workspace_id)
    or lower(invited_email) = lower(coalesce((select email from public.profiles where id = auth.uid()), ''))
  );

create policy "workspace_invitations_manage" on public.workspace_invitations
  for all
  using (public.can_manage_workspace_team(workspace_id))
  with check (public.can_manage_workspace_team(workspace_id));

-- projects: strict assignment scoping for non-owner/admin team roles + read-only enforcement for viewers
drop policy if exists "projects_select_access" on public.projects;
drop policy if exists "projects_write_workspace" on public.projects;
drop policy if exists "projects_insert_workspace" on public.projects;
drop policy if exists "projects_update_workspace" on public.projects;
drop policy if exists "projects_delete_workspace" on public.projects;

create policy "projects_select_access" on public.projects
  for select using (public.has_project_access(id));

create policy "projects_insert_workspace" on public.projects
  for insert with check (
    public.get_workspace_member_role(workspace_id) in ('super_admin', 'owner', 'admin', 'project_manager', 'editor')
  );

create policy "projects_update_workspace" on public.projects
  for update
  using (public.can_edit_project(id))
  with check (public.can_edit_project(id));

create policy "projects_delete_workspace" on public.projects
  for delete using (public.can_manage_project(id));

-- project_team_assignments
drop policy if exists "pta_select" on public.project_team_assignments;
drop policy if exists "pta_manage" on public.project_team_assignments;

create policy "pta_select" on public.project_team_assignments
  for select using (public.has_project_access(project_id) or public.can_manage_workspace_team(workspace_id));

create policy "pta_manage" on public.project_team_assignments
  for all
  using (public.can_manage_project(project_id))
  with check (public.can_manage_project(project_id));

-- project_files: respect project assignment & block viewer mutations
drop policy if exists "files_select_workspace_members" on public.project_files;
drop policy if exists "files_insert_managers" on public.project_files;
drop policy if exists "files_update_managers" on public.project_files;
drop policy if exists "files_delete_managers" on public.project_files;

create policy "files_select_workspace_members" on public.project_files
  for select using (public.has_project_access(project_id));

create policy "files_insert_managers" on public.project_files
  for insert with check (public.can_edit_project(project_id));

create policy "files_update_managers" on public.project_files
  for update
  using (public.can_edit_project(project_id))
  with check (public.can_edit_project(project_id));

create policy "files_delete_managers" on public.project_files
  for delete using (public.can_manage_project(project_id) or public.can_edit_project(project_id));

-- project_activity: workspace-level events visible to owner/admin/project_manager; project events to assigned members + client-visible
drop policy if exists "activity_select" on public.project_activity;
drop policy if exists "project_activity_select_collab" on public.project_activity;
drop policy if exists "activity_insert_workspace" on public.project_activity;

create policy "project_activity_select_scoped" on public.project_activity
  for select using (
    (
      project_id is null and public.get_workspace_member_role(workspace_id) in ('super_admin', 'owner', 'admin')
    )
    or (
      project_id is not null and (
        public.has_project_access(project_id)
        or (is_client_visible = true and public.has_active_client_project_access(project_id))
      )
    )
  );

create policy "activity_insert_workspace" on public.project_activity
  for insert with check (public.has_workspace_access(workspace_id));

-- analytics_events: readable by workspace members, scoped by role in backend + RLS
drop policy if exists "analytics_workspace" on public.analytics_events;
create policy "analytics_workspace" on public.analytics_events
  for select using (
    public.get_workspace_member_role(workspace_id) in ('super_admin', 'owner', 'admin')
    or (project_id is not null and public.has_project_access(project_id))
  );

-- notifications: user can read, update, delete own notifications
drop policy if exists "notifications_own" on public.notifications;
drop policy if exists "notifications_own_select" on public.notifications;
drop policy if exists "notifications_own_update" on public.notifications;
drop policy if exists "notifications_own_delete" on public.notifications;

create policy "notifications_own_select" on public.notifications
  for select using (user_id = auth.uid());

create policy "notifications_own_update" on public.notifications
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "notifications_own_delete" on public.notifications
  for delete using (user_id = auth.uid());

-- notification_preferences: strictly user's own preferences
drop policy if exists "notif_prefs_own" on public.notification_preferences;
create policy "notif_prefs_own" on public.notification_preferences
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- email_notification_logs: owner & admin inspect workspace delivery history; user sees their own logs
drop policy if exists "email_logs_select" on public.email_notification_logs;
create policy "email_logs_select" on public.email_notification_logs
  for select using (
    user_id = auth.uid()
    or (workspace_id is not null and public.can_manage_workspace_team(workspace_id))
  );

-- Repair onboarding RLS policies idempotently on existing live databases
drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (id = auth.uid());

drop policy if exists "workspaces_select_member" on public.workspaces;
create policy "workspaces_select_member" on public.workspaces
  for select using (owner_id = auth.uid() or public.has_workspace_access(id));

drop policy if exists "workspaces_insert_owner" on public.workspaces;
create policy "workspaces_insert_owner" on public.workspaces
  for insert with check (owner_id = auth.uid());

drop policy if exists "subscriptions_insert_owner" on public.subscriptions;
create policy "subscriptions_insert_owner" on public.subscriptions
  for insert with check (
    plan_code = 'starter'
    and exists (select 1 from public.workspaces w where w.id = workspace_id and w.owner_id = auth.uid())
  );

drop policy if exists "storage_usage_insert_owner" on public.storage_usage;
create policy "storage_usage_insert_owner" on public.storage_usage
  for insert with check (
    exists (select 1 from public.workspaces w where w.id = workspace_id and w.owner_id = auth.uid())
  );

-- ============================================================================
-- 12. Realtime Publication Additions (Non-destructive)
-- ============================================================================
do $$ begin
  alter publication supabase_realtime add table public.project_activity;
exception when others then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.workspace_members;
exception when others then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.workspace_invitations;
exception when others then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.project_team_assignments;
exception when others then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.notification_preferences;
exception when others then null; end $$;
