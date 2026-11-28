begin;

-- 풀이 기록 목록이 플랫폼(프로그래머스·백준)과 백준 티어를 함께 돌려준다.
create or replace function public.dashboard_solves_page(page_number integer default 1)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with totals as (
    select count(*) as total_count
    from public.solve_events event
    where event.user_id = (select auth.uid())
  ), paging as (
    select total_count,
      least(greatest(coalesce(page_number, 1), 1)::bigint, greatest((total_count + 9) / 10, 1)) as page
    from totals
  ), page_entries as (
    select event.id, event.platform, event.problem_id, event.title, event.url, event.language,
      event.problem_type, event.difficulty, event.tier, event.accepted_at
    from public.solve_events event
    where event.user_id = (select auth.uid())
    order by event.accepted_at desc, event.id desc
    limit 10 offset (select (page - 1) * 10 from paging)
  )
  select jsonb_build_object(
    'entries', coalesce((select jsonb_agg(to_jsonb(entry) order by entry.accepted_at desc, entry.id desc) from page_entries entry), '[]'::jsonb),
    'page', paging.page,
    'totalCount', paging.total_count
  )
  from paging;
$$;

commit;
