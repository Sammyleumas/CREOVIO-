-- ============================================================================
-- CREOVIO — Migration 0011: Increase Free Starter Plan Active Projects to 5
-- Safe & idempotent to run in Supabase SQL Editor on existing databases.
-- ============================================================================

alter table public.subscriptions
  alter column active_projects_limit set default 5;

update public.subscriptions
set active_projects_limit = 5,
    updated_at = now()
where plan_code = 'starter'
  and active_projects_limit = 3;

update public.platform_settings
set value = jsonb_set(
  value,
  '{plans}',
  (
    select jsonb_agg(
      case
        when p->>'code' = 'starter' then
          jsonb_set(
            jsonb_set(p, '{active_projects_limit}', '5'::jsonb),
            '{features}',
            coalesce(
              (
                select jsonb_agg(
                  case
                    when f = 'Up to 3 active projects' then to_jsonb('Up to 5 active projects'::text)
                    else to_jsonb(f)
                  end
                )
                from jsonb_array_elements_text(p->'features') as f
              ),
              p->'features'
            )
          )
        else p
      end
    )
    from jsonb_array_elements(value->'plans') as p
  )
)
where key = 'plan_catalog'
  and jsonb_typeof(value->'plans') = 'array';
