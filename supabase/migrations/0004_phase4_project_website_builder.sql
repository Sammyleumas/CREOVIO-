-- ============================================================================
-- CREOVIO — Phase 4: Project Website Builder & Five Presentation Templates
-- Migration: 0004_phase4_project_website_builder.sql
-- Safe to execute in Supabase SQL Editor after 0001, 0002 & 0003 migrations.
-- Does NOT modify, drop, or reset any Phase 1-3 tables.
-- ============================================================================

-- 1. Project Websites (1 customized website per project with unique public slug)
create table if not exists public.project_websites (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique references public.projects(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  template_type text not null default 'photography' check (
    template_type in (
      'photography',
      'videography',
      'graphic_design',
      'brand_identity',
      'web_design_dev'
    )
  ),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$'),
  website_title text not null default '',
  website_description text not null default '',
  website_status text not null default 'draft' check (
    website_status in ('draft', 'ready_to_publish', 'published', 'unpublished')
  ),
  theme_settings jsonb not null default '{}'::jsonb,
  layout_settings jsonb not null default '{}'::jsonb,
  seo_settings jsonb not null default '{}'::jsonb,
  brand_profile jsonb not null default '{}'::jsonb,
  published_snapshot jsonb,
  publication_version integer not null default 0 check (publication_version >= 0),
  published_at timestamptz,
  last_published_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_project_websites_workspace
  on public.project_websites(workspace_id, updated_at desc);

create index if not exists idx_project_websites_published_slug
  on public.project_websites(slug)
  where website_status = 'published';

drop trigger if exists trg_project_websites_updated_at on public.project_websites;
create trigger trg_project_websites_updated_at
  before update on public.project_websites
  for each row execute function public.set_updated_at();

-- 2. Website Sections (Modular, reorderable, hideable template blocks)
create table if not exists public.website_sections (
  id uuid primary key default gen_random_uuid(),
  website_id uuid not null references public.project_websites(id) on delete cascade,
  section_type text not null,
  section_title text not null default '',
  section_content jsonb not null default '{}'::jsonb,
  display_settings jsonb not null default '{}'::jsonb,
  is_visible boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_website_sections_website_order
  on public.website_sections(website_id, sort_order asc);

drop trigger if exists trg_website_sections_updated_at on public.website_sections;
create trigger trg_website_sections_updated_at
  before update on public.website_sections
  for each row execute function public.set_updated_at();

-- 3. Website Media (Authoritative references to existing project_files; never duplicates originals)
create table if not exists public.website_media (
  id uuid primary key default gen_random_uuid(),
  website_id uuid not null references public.project_websites(id) on delete cascade,
  section_id uuid references public.website_sections(id) on delete set null,
  file_id uuid not null references public.project_files(id) on delete cascade,
  media_role text not null default 'gallery' check (
    media_role in (
      'hero',
      'gallery',
      'video',
      'poster',
      'bts',
      'mockup',
      'before_image',
      'after_image',
      'logo_primary',
      'logo_secondary',
      'brand_mark',
      'brand_pattern',
      'brand_guideline',
      'screenshot',
      'handover_doc',
      'social_og'
    )
  ),
  caption text,
  display_settings jsonb not null default '{}'::jsonb,
  sort_order integer not null default 0,
  is_public_approved boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_website_media_website_order
  on public.website_media(website_id, sort_order asc);

create index if not exists idx_website_media_file
  on public.website_media(file_id);

-- 4. Website Publication Logs (Immutable publication history)
create table if not exists public.website_publication_logs (
  id uuid primary key default gen_random_uuid(),
  website_id uuid not null references public.project_websites(id) on delete cascade,
  published_by uuid references public.profiles(id) on delete set null,
  publication_status text not null check (
    publication_status in ('published', 'republished', 'unpublished')
  ),
  publication_version integer not null default 1 check (publication_version >= 1),
  notes text,
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_website_publication_logs_website
  on public.website_publication_logs(website_id, published_at desc);

-- 5. Enforce Media Reference Integrity (referenced file must belong to same project & workspace)
create or replace function public.website_media_matches_project(target_website_id uuid, target_file_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.project_websites pw
    join public.project_files pf on pf.id = target_file_id
    where pw.id = target_website_id
      and pf.project_id = pw.project_id
      and pf.workspace_id = pw.workspace_id
      and pf.deleted_at is null
  );
$$;

-- 6. Row Level Security (RLS)
alter table public.project_websites enable row level security;
alter table public.website_sections enable row level security;
alter table public.website_media enable row level security;
alter table public.website_publication_logs enable row level security;

-- project_websites policies
drop policy if exists "project_websites_select_workspace_or_published" on public.project_websites;
drop policy if exists "project_websites_manage_editors" on public.project_websites;

create policy "project_websites_select_workspace_or_published" on public.project_websites
  for select
  using (
    website_status = 'published'
    or public.has_workspace_access(workspace_id)
  );

create policy "project_websites_manage_editors" on public.project_websites
  for all
  to authenticated
  using (public.can_manage_workspace_files(workspace_id))
  with check (public.can_manage_workspace_files(workspace_id));

-- website_sections policies
drop policy if exists "website_sections_select_workspace_or_published" on public.website_sections;
drop policy if exists "website_sections_manage_editors" on public.website_sections;

create policy "website_sections_select_workspace_or_published" on public.website_sections
  for select
  using (
    exists (
      select 1 from public.project_websites pw
      where pw.id = website_id
        and (
          public.has_workspace_access(pw.workspace_id)
          or (pw.website_status = 'published' and is_visible = true)
        )
    )
  );

create policy "website_sections_manage_editors" on public.website_sections
  for all
  to authenticated
  using (
    exists (
      select 1 from public.project_websites pw
      where pw.id = website_id
        and public.can_manage_workspace_files(pw.workspace_id)
    )
  )
  with check (
    exists (
      select 1 from public.project_websites pw
      where pw.id = website_id
        and public.can_manage_workspace_files(pw.workspace_id)
    )
  );

-- website_media policies
drop policy if exists "website_media_select_workspace_or_published" on public.website_media;
drop policy if exists "website_media_manage_editors" on public.website_media;

create policy "website_media_select_workspace_or_published" on public.website_media
  for select
  using (
    exists (
      select 1 from public.project_websites pw
      where pw.id = website_id
        and (
          public.has_workspace_access(pw.workspace_id)
          or (pw.website_status = 'published' and is_public_approved = true)
        )
    )
  );

create policy "website_media_manage_editors" on public.website_media
  for all
  to authenticated
  using (
    exists (
      select 1 from public.project_websites pw
      where pw.id = website_id
        and public.can_manage_workspace_files(pw.workspace_id)
    )
  )
  with check (
    exists (
      select 1 from public.project_websites pw
      where pw.id = website_id
        and public.can_manage_workspace_files(pw.workspace_id)
    )
    and public.website_media_matches_project(website_id, file_id)
  );

-- website_publication_logs policies (Workspace only; never publicly readable)
drop policy if exists "website_publication_logs_select_workspace" on public.website_publication_logs;
drop policy if exists "website_publication_logs_insert_editors" on public.website_publication_logs;

create policy "website_publication_logs_select_workspace" on public.website_publication_logs
  for select
  to authenticated
  using (
    exists (
      select 1 from public.project_websites pw
      where pw.id = website_id
        and public.has_workspace_access(pw.workspace_id)
    )
  );

create policy "website_publication_logs_insert_editors" on public.website_publication_logs
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.project_websites pw
      where pw.id = website_id
        and public.can_manage_workspace_files(pw.workspace_id)
    )
  );
