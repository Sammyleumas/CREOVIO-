-- ============================================================================
-- CREOVIO — Phase 6: Real-Time Collaboration, Messaging, Feedback, Revisions & Approvals
-- Migration: 0006_phase6_collaboration_messaging_revisions_approvals.sql
-- Safe to execute in Supabase SQL Editor after 0001–0005 migrations.
-- Preserves all existing data cleanly.
-- ============================================================================

-- 1. Project Revision Policy Configuration Fields
alter table public.projects
  add column if not exists require_revision_acknowledgment boolean not null default true,
  add column if not exists allow_additional_revisions boolean not null default true,
  add column if not exists additional_revision_rounds_granted integer not null default 0;

do $$ begin
  alter table public.projects
    add constraint projects_additional_revisions_nonneg
    check (additional_revision_rounds_granted >= 0);
exception when duplicate_object then null; end $$;

-- 2. Collaboration Authorization Helper Function
create or replace function public.can_collaborate_on_project(target_project_id uuid)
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
        public.has_workspace_access(p.workspace_id)
        or public.has_active_client_project_access(p.id)
        or public.is_super_admin()
      )
  );
$$;

-- Helper returning true when a file is visible to the client (exact version OR shared root lineage) or caller is workspace member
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
        public.has_workspace_access(p.workspace_id)
        or public.is_super_admin()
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

-- 3. project_messages (Real-time paginated per-project conversations)
create table if not exists public.project_messages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  sender_name text not null default 'User',
  sender_role text not null default 'creator' check (sender_role in ('creator', 'team_member', 'client', 'system')),
  message_content text not null default '',
  message_type text not null default 'text' check (
    message_type in ('text', 'image', 'pdf', 'file', 'system_notification', 'revision_update', 'approval_update')
  ),
  attachment_file_id uuid references public.project_files(id) on delete set null,
  attachment_filename text,
  attachment_mime_type text,
  attachment_size_bytes bigint,
  client_nonce text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_project_messages_project_created
  on public.project_messages (project_id, created_at desc);

create unique index if not exists idx_project_messages_sender_nonce
  on public.project_messages (project_id, sender_id, client_nonce)
  where client_nonce is not null;

drop trigger if exists trg_project_messages_updated_at on public.project_messages;
create trigger trg_project_messages_updated_at
  before update on public.project_messages
  for each row execute function public.set_updated_at();

-- 4. message_read_receipts
create table if not exists public.message_read_receipts (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.project_messages(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  read_at timestamptz not null default now(),
  unique (message_id, user_id)
);

create index if not exists idx_message_read_receipts_project_user
  on public.message_read_receipts (project_id, user_id, read_at desc);

-- 5. file_comments (Threaded comments tied to specific file & file_version)
create table if not exists public.file_comments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  file_id uuid not null references public.project_files(id) on delete cascade,
  root_file_id uuid,
  file_version_id uuid references public.file_versions(id) on delete set null,
  version_number integer not null default 1 check (version_number >= 1),
  author_id uuid references public.profiles(id) on delete set null,
  author_name text not null default 'User',
  author_role text not null default 'client' check (author_role in ('creator', 'team_member', 'client')),
  parent_comment_id uuid references public.file_comments(id) on delete cascade,
  comment_content text not null,
  comment_status text not null default 'open' check (comment_status in ('open', 'resolved')),
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_file_comments_file_created
  on public.file_comments (file_id, created_at asc);

create index if not exists idx_file_comments_project_status
  on public.file_comments (project_id, comment_status, created_at desc);

drop trigger if exists trg_file_comments_updated_at on public.file_comments;
create trigger trg_file_comments_updated_at
  before update on public.file_comments
  for each row execute function public.set_updated_at();

-- 6. image_annotations & image_annotation_replies (Normalized 0..1 coordinates bound to file_version)
create table if not exists public.image_annotations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  file_id uuid not null references public.project_files(id) on delete cascade,
  root_file_id uuid,
  file_version_id uuid references public.file_versions(id) on delete set null,
  version_number integer not null default 1 check (version_number >= 1),
  author_id uuid references public.profiles(id) on delete set null,
  author_name text not null default 'User',
  author_role text not null default 'client' check (author_role in ('creator', 'team_member', 'client')),
  coordinate_x numeric(7,6) not null check (coordinate_x >= 0 and coordinate_x <= 1),
  coordinate_y numeric(7,6) not null check (coordinate_y >= 0 and coordinate_y <= 1),
  marker_number integer not null default 1 check (marker_number >= 1),
  annotation_content text not null,
  annotation_status text not null default 'open' check (annotation_status in ('open', 'resolved')),
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_image_annotations_file_version
  on public.image_annotations (file_id, version_number, created_at asc);

create index if not exists idx_image_annotations_project_status
  on public.image_annotations (project_id, annotation_status, created_at desc);

drop trigger if exists trg_image_annotations_updated_at on public.image_annotations;
create trigger trg_image_annotations_updated_at
  before update on public.image_annotations
  for each row execute function public.set_updated_at();

create table if not exists public.image_annotation_replies (
  id uuid primary key default gen_random_uuid(),
  annotation_id uuid not null references public.image_annotations(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  author_name text not null default 'User',
  author_role text not null default 'client' check (author_role in ('creator', 'team_member', 'client')),
  reply_content text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_image_annotation_replies_ann
  on public.image_annotation_replies (annotation_id, created_at asc);

drop trigger if exists trg_image_annotation_replies_updated_at on public.image_annotation_replies;
create trigger trg_image_annotation_replies_updated_at
  before update on public.image_annotation_replies
  for each row execute function public.set_updated_at();

-- 7. video_comments (Playback timestamp seconds bound to file & file_version)
create table if not exists public.video_comments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  file_id uuid not null references public.project_files(id) on delete cascade,
  root_file_id uuid,
  file_version_id uuid references public.file_versions(id) on delete set null,
  version_number integer not null default 1 check (version_number >= 1),
  author_id uuid references public.profiles(id) on delete set null,
  author_name text not null default 'User',
  author_role text not null default 'client' check (author_role in ('creator', 'team_member', 'client')),
  parent_comment_id uuid references public.video_comments(id) on delete cascade,
  timestamp_seconds numeric(10,3) not null check (timestamp_seconds >= 0),
  comment_content text not null,
  comment_status text not null default 'open' check (comment_status in ('open', 'resolved')),
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_video_comments_file_ts
  on public.video_comments (file_id, timestamp_seconds asc, created_at asc);

create index if not exists idx_video_comments_project_status
  on public.video_comments (project_id, comment_status, created_at desc);

drop trigger if exists trg_video_comments_updated_at on public.video_comments;
create trigger trg_video_comments_updated_at
  before update on public.video_comments
  for each row execute function public.set_updated_at();

-- 8. Extend revision_requests & create revision_history (Full Phase 6 Revision Lifecycle)
alter table public.revision_requests
  add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade,
  add column if not exists requested_by uuid references public.profiles(id) on delete set null,
  add column if not exists assigned_to uuid references public.profiles(id) on delete set null,
  add column if not exists assigned_to_name text,
  add column if not exists related_file_id uuid references public.project_files(id) on delete set null,
  add column if not exists related_file_version_id uuid references public.file_versions(id) on delete set null,
  add column if not exists related_version_number integer,
  add column if not exists attachment_file_id uuid references public.project_files(id) on delete set null,
  add column if not exists reference_annotation_id uuid references public.image_annotations(id) on delete set null,
  add column if not exists reference_video_comment_id uuid references public.video_comments(id) on delete set null,
  add column if not exists title text not null default 'Revision Request',
  add column if not exists priority text not null default 'normal',
  add column if not exists revision_status text not null default 'requested',
  add column if not exists completed_at timestamptz;

do $$ begin
  alter table public.revision_requests
    add constraint revision_requests_priority_check
    check (priority in ('low', 'normal', 'high', 'urgent'));
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.revision_requests
    add constraint revision_requests_revision_status_check
    check (revision_status in ('requested', 'acknowledged', 'in_progress', 'submitted_for_review', 'changes_requested', 'completed', 'cancelled'));
exception when duplicate_object then null; end $$;

create index if not exists idx_revision_requests_project_status_created
  on public.revision_requests (project_id, revision_status, created_at desc);

create table if not exists public.revision_history (
  id uuid primary key default gen_random_uuid(),
  revision_id uuid not null references public.revision_requests(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  previous_status text,
  new_status text not null,
  changed_by uuid references public.profiles(id) on delete set null,
  changed_by_name text not null default 'System',
  explanation text,
  created_at timestamptz not null default now()
);

create index if not exists idx_revision_history_revision_created
  on public.revision_history (revision_id, created_at asc);

-- 9. approval_requests & approval_history (Strict Version-Bound Deliverable Approvals)
create table if not exists public.approval_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  file_id uuid not null references public.project_files(id) on delete cascade,
  root_file_id uuid,
  file_version_id uuid references public.file_versions(id) on delete set null,
  version_number integer not null default 1 check (version_number >= 1),
  submitted_by uuid references public.profiles(id) on delete set null,
  submitted_by_name text not null default 'Creator',
  approval_status text not null default 'awaiting_client_review' check (
    approval_status in ('not_submitted', 'awaiting_client_review', 'approved', 'changes_requested', 'withdrawn')
  ),
  submission_comment text,
  submitted_at timestamptz not null default now(),
  decided_by uuid references public.profiles(id) on delete set null,
  decided_by_name text,
  decided_at timestamptz,
  decision_comment text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_approval_requests_project_submitted
  on public.approval_requests (project_id, submitted_at desc);

create index if not exists idx_approval_requests_file_status
  on public.approval_requests (file_id, approval_status);

drop trigger if exists trg_approval_requests_updated_at on public.approval_requests;
create trigger trg_approval_requests_updated_at
  before update on public.approval_requests
  for each row execute function public.set_updated_at();

create table if not exists public.approval_history (
  id uuid primary key default gen_random_uuid(),
  approval_request_id uuid not null references public.approval_requests(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  file_id uuid not null references public.project_files(id) on delete cascade,
  file_version_id uuid references public.file_versions(id) on delete set null,
  version_number integer not null default 1,
  previous_status text,
  new_status text not null,
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text not null default 'User',
  comment text,
  created_at timestamptz not null default now()
);

create index if not exists idx_approval_history_project_created
  on public.approval_history (project_id, created_at desc);

-- 10. Extend project_activity & client_notifications
alter table public.project_activity
  add column if not exists related_file_id uuid references public.project_files(id) on delete set null,
  add column if not exists is_client_visible boolean not null default true;

create index if not exists idx_project_activity_project_visible_created
  on public.project_activity (project_id, is_client_visible, created_at desc);

alter table public.client_notifications
  add column if not exists related_file_id uuid references public.project_files(id) on delete set null,
  add column if not exists action_url text;

do $$ begin
  alter table public.client_notifications drop constraint if exists client_notifications_notification_type_check;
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
      'file_comment_reply',
      'image_annotation_added',
      'video_comment_added',
      'revision_requested',
      'revision_acknowledged',
      'revision_in_progress',
      'revision_submitted_for_review',
      'revision_completed',
      'new_file_version_uploaded',
      'approval_requested',
      'deliverable_approved',
      'deliverable_changes_requested'
    ));
exception when others then null; end $$;

create index if not exists idx_notifications_user_read_created
  on public.notifications (user_id, read_at, created_at desc);

-- 11. Enable Row Level Security & Strict Policies
alter table public.project_messages enable row level security;
alter table public.message_read_receipts enable row level security;
alter table public.file_comments enable row level security;
alter table public.image_annotations enable row level security;
alter table public.image_annotation_replies enable row level security;
alter table public.video_comments enable row level security;
alter table public.revision_requests enable row level security;
alter table public.revision_history enable row level security;
alter table public.approval_requests enable row level security;
alter table public.approval_history enable row level security;
alter table public.project_activity enable row level security;
alter table public.notifications enable row level security;

-- project_messages
drop policy if exists "project_messages_select" on public.project_messages;
drop policy if exists "project_messages_insert" on public.project_messages;
drop policy if exists "project_messages_update_own" on public.project_messages;

create policy "project_messages_select" on public.project_messages
  for select using (deleted_at is null and public.can_collaborate_on_project(project_id));

create policy "project_messages_insert" on public.project_messages
  for insert with check (sender_id = auth.uid() and public.can_collaborate_on_project(project_id));

create policy "project_messages_update_own" on public.project_messages
  for update using (sender_id = auth.uid() and public.can_collaborate_on_project(project_id));

-- message_read_receipts
drop policy if exists "message_read_receipts_select" on public.message_read_receipts;
drop policy if exists "message_read_receipts_upsert_own" on public.message_read_receipts;

create policy "message_read_receipts_select" on public.message_read_receipts
  for select using (public.can_collaborate_on_project(project_id));

create policy "message_read_receipts_upsert_own" on public.message_read_receipts
  for all using (user_id = auth.uid() and public.can_collaborate_on_project(project_id))
  with check (user_id = auth.uid() and public.can_collaborate_on_project(project_id));

-- file_comments
drop policy if exists "file_comments_select" on public.file_comments;
drop policy if exists "file_comments_insert" on public.file_comments;
drop policy if exists "file_comments_update" on public.file_comments;
drop policy if exists "file_comments_delete_own" on public.file_comments;

create policy "file_comments_select" on public.file_comments
  for select using (deleted_at is null and public.can_access_project_file_collaboration(project_id, file_id));

create policy "file_comments_insert" on public.file_comments
  for insert with check (author_id = auth.uid() and public.can_access_project_file_collaboration(project_id, file_id));

create policy "file_comments_update" on public.file_comments
  for update using (
    (author_id = auth.uid() or public.has_workspace_access(workspace_id))
    and public.can_access_project_file_collaboration(project_id, file_id)
  );

create policy "file_comments_delete_own" on public.file_comments
  for delete using (author_id = auth.uid() and public.can_collaborate_on_project(project_id));

-- image_annotations
drop policy if exists "image_annotations_select" on public.image_annotations;
drop policy if exists "image_annotations_insert" on public.image_annotations;
drop policy if exists "image_annotations_update" on public.image_annotations;

create policy "image_annotations_select" on public.image_annotations
  for select using (public.can_access_project_file_collaboration(project_id, file_id));

create policy "image_annotations_insert" on public.image_annotations
  for insert with check (author_id = auth.uid() and public.can_access_project_file_collaboration(project_id, file_id));

create policy "image_annotations_update" on public.image_annotations
  for update using (
    (author_id = auth.uid() or public.has_workspace_access(workspace_id))
    and public.can_access_project_file_collaboration(project_id, file_id)
  );

-- image_annotation_replies
drop policy if exists "image_annotation_replies_select" on public.image_annotation_replies;
drop policy if exists "image_annotation_replies_insert" on public.image_annotation_replies;

create policy "image_annotation_replies_select" on public.image_annotation_replies
  for select using (public.can_collaborate_on_project(project_id));

create policy "image_annotation_replies_insert" on public.image_annotation_replies
  for insert with check (author_id = auth.uid() and public.can_collaborate_on_project(project_id));

-- video_comments
drop policy if exists "video_comments_select" on public.video_comments;
drop policy if exists "video_comments_insert" on public.video_comments;
drop policy if exists "video_comments_update" on public.video_comments;

create policy "video_comments_select" on public.video_comments
  for select using (public.can_access_project_file_collaboration(project_id, file_id));

create policy "video_comments_insert" on public.video_comments
  for insert with check (author_id = auth.uid() and public.can_access_project_file_collaboration(project_id, file_id));

create policy "video_comments_update" on public.video_comments
  for update using (
    (author_id = auth.uid() or public.has_workspace_access(workspace_id))
    and public.can_access_project_file_collaboration(project_id, file_id)
  );

-- revision_requests & revision_history
drop policy if exists "revision_requests_select" on public.revision_requests;
drop policy if exists "revision_requests_insert" on public.revision_requests;
drop policy if exists "revision_requests_update" on public.revision_requests;

create policy "revision_requests_select" on public.revision_requests
  for select using (public.can_collaborate_on_project(project_id));

create policy "revision_requests_insert" on public.revision_requests
  for insert with check (public.can_collaborate_on_project(project_id));

create policy "revision_requests_update" on public.revision_requests
  for update using (public.can_collaborate_on_project(project_id));

drop policy if exists "revision_history_select" on public.revision_history;
create policy "revision_history_select" on public.revision_history
  for select using (public.can_collaborate_on_project(project_id));

-- approval_requests & approval_history
drop policy if exists "approval_requests_select" on public.approval_requests;
drop policy if exists "approval_requests_insert_workspace" on public.approval_requests;
drop policy if exists "approval_requests_update_collab" on public.approval_requests;

create policy "approval_requests_select" on public.approval_requests
  for select using (public.can_collaborate_on_project(project_id));

create policy "approval_requests_insert_workspace" on public.approval_requests
  for insert with check (public.can_manage_workspace_files(workspace_id));

create policy "approval_requests_update_collab" on public.approval_requests
  for update using (public.can_collaborate_on_project(project_id));

drop policy if exists "approval_history_select" on public.approval_history;
create policy "approval_history_select" on public.approval_history
  for select using (public.can_collaborate_on_project(project_id));

-- project_activity: workspace members see everything; active clients see only is_client_visible = true
drop policy if exists "project_activity_select_collab" on public.project_activity;
create policy "project_activity_select_collab" on public.project_activity
  for select using (
    public.has_workspace_access(workspace_id)
    or (is_client_visible = true and public.has_active_client_project_access(project_id))
  );

-- notifications (creator/user inbox)
drop policy if exists "notifications_own_select" on public.notifications;
drop policy if exists "notifications_own_update" on public.notifications;

create policy "notifications_own_select" on public.notifications
  for select using (user_id = auth.uid());

create policy "notifications_own_update" on public.notifications
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 12. Enable Supabase Realtime Replication for Collaboration Tables
do $$ begin
  alter publication supabase_realtime add table public.project_messages;
exception when others then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.message_read_receipts;
exception when others then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.file_comments;
exception when others then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.image_annotations;
exception when others then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.video_comments;
exception when others then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.revision_requests;
exception when others then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.approval_requests;
exception when others then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when others then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.client_notifications;
exception when others then null; end $$;
