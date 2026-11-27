-- ============================================================================
-- CREOVIO — Phase 2: Creator Workspace, Projects & Client Management
-- Migration: 0002_phase2_workspace_projects_clients.sql
-- Safe to execute in Supabase SQL Editor after 0001_initial_schema.sql.
-- ============================================================================

-- 1. Workspace profile extensions (business description & identity tagline)
alter table public.workspaces
  add column if not exists description text not null default '',
  add column if not exists tagline text not null default '';

-- 2. Support all 6 project categories (including 'other_creative') in a transaction-safe way
alter table public.project_templates
  drop constraint if exists project_templates_category_check;

alter table public.project_templates
  alter column category type text using category::text;

alter table public.project_templates
  add constraint project_templates_category_check
  check (category in (
    'photography',
    'videography',
    'graphic_design',
    'brand_identity',
    'web_design_dev',
    'other_creative'
  ));

alter table public.projects
  drop constraint if exists projects_template_category_check;

alter table public.projects
  alter column template_category drop default;

alter table public.projects
  alter column template_category type text using template_category::text;

alter table public.projects
  alter column template_category set default 'photography';

alter table public.projects
  add constraint projects_template_category_check
  check (template_category in (
    'photography',
    'videography',
    'graphic_design',
    'brand_identity',
    'web_design_dev',
    'other_creative'
  ));

-- 3. Assigned team members on projects
alter table public.projects
  add column if not exists assigned_member_ids uuid[] not null default '{}';

-- 4. Client invitation tracking & case-insensitive duplicate prevention
alter table public.clients
  add column if not exists invite_status text not null default 'not_invited'
    check (invite_status in ('not_invited', 'invited', 'accepted')),
  add column if not exists invited_at timestamptz;

create unique index if not exists idx_clients_workspace_lower_email
  on public.clients (workspace_id, lower(email));

create index if not exists idx_clients_workspace_created
  on public.clients (workspace_id, created_at desc);

-- 5. Performance indexes for Phase 2 workspace queries
create index if not exists idx_projects_client
  on public.projects (client_id);

create index if not exists idx_projects_deadline
  on public.projects (deadline);

create index if not exists idx_projects_workspace_updated
  on public.projects (workspace_id, updated_at desc);

create index if not exists idx_project_activity_workspace_created
  on public.project_activity (workspace_id, created_at desc);

create index if not exists idx_revision_requests_project_status
  on public.revision_requests (project_id, status);

-- 6. Ensure activity inserts & project writes enforce workspace access cleanly
drop policy if exists "projects_write_workspace" on public.projects;
create policy "projects_write_workspace" on public.projects
  for all
  using (public.has_workspace_access(workspace_id))
  with check (public.has_workspace_access(workspace_id));

drop policy if exists "clients_workspace_access" on public.clients;
create policy "clients_workspace_access" on public.clients
  for all
  using (public.has_workspace_access(workspace_id))
  with check (public.has_workspace_access(workspace_id));

drop policy if exists "activity_insert_workspace" on public.project_activity;
create policy "activity_insert_workspace" on public.project_activity
  for insert
  with check (public.has_workspace_access(workspace_id));

-- 7. Seed 'Other Creative Projects' template alongside the 5 specialized templates
insert into public.project_templates (slug, name, category, description, default_layout_config, is_system)
values (
  'other-creative-studio',
  'Custom Creative Showcase',
  'other_creative',
  'Flexible modular presentation layout for 3D art, illustration, sound design, architecture, copywriting, and multidisciplinary creative deliverables.',
  '{"heroStyle":"minimal-editorial","galleryLayout":"grid","flexibleSections":true}'::jsonb,
  true
)
on conflict (slug) do nothing;
