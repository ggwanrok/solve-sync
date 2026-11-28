begin;

-- 공통 난이도 척도: solved.ac 레벨(1 브론즈5 ~ 30 루비1). 프로그래머스 Lv은 대응 티어로 환산한다.
alter table public.solve_events add column if not exists tier smallint;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'solve_events_tier_check') then
    alter table public.solve_events add constraint solve_events_tier_check check (tier between 1 and 30);
  end if;
end $$;

-- Lv0 브론즈4, Lv1 실버5, Lv2 실버1, Lv3 골드4, Lv4 플래티넘4, Lv5 다이아5
create or replace function public.solve_event_tier(event_tier smallint, event_difficulty smallint)
returns smallint language sql immutable set search_path = '' as $$
  select coalesce(event_tier, (array[2, 6, 10, 12, 17, 21]::smallint[])[event_difficulty + 1])
$$;

-- 티어당 약 1.13배: 5 * 11^((tier - 2) / 19). 브론즈4 5점, 다이아5 55점.
create or replace function public.tier_points(tier smallint)
returns integer language sql immutable set search_path = '' as $$
  select round(5 * power(11::float8, (tier - 2) / 19.0::float8))::integer
$$;

-- 공통 티어 가중치로 유형별 점수를 계산한다.
drop function if exists public.dashboard_ranking(integer);
drop function if exists public.dashboard_ranking_page(integer);
create or replace function public.dashboard_ranking_page(page_number integer default 1, ranking_type text default 'algorithm')
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with selected_type as (
    select case when ranking_type = 'sql' then 'sql' else 'algorithm' end as problem_type
  ), difficulty_ranked as (
    select
      event.user_id,
      event.problem_type,
      event.difficulty,
      public.solve_event_tier(event.tier, event.difficulty) as tier,
      row_number() over (
        partition by event.user_id, event.problem_type
        order by public.solve_event_tier(event.tier, event.difficulty) desc nulls last, event.accepted_at asc, event.id asc
      ) as difficulty_position
    from public.solve_events event
    where event.problem_type in ('algorithm', 'sql')
  ),
  type_aggregates as (
    select
      solve.user_id,
      solve.problem_type,
      count(*)::bigint as total_solved,
      (
        coalesce(sum(
          case
            when solve.difficulty_position <= 100 and solve.tier is not null
              then public.tier_points(solve.tier)
            else 0
          end
        ), 0)
        + round(200 * (1 - power(0.997::numeric, count(*)::numeric)))
      )::bigint as type_score,
      count(*) filter (where solve.difficulty = 0)::bigint as level_0_solved,
      count(*) filter (where solve.difficulty = 1)::bigint as level_1_solved,
      count(*) filter (where solve.difficulty = 2)::bigint as level_2_solved,
      count(*) filter (where solve.difficulty = 3)::bigint as level_3_solved,
      count(*) filter (where solve.difficulty = 4)::bigint as level_4_solved,
      count(*) filter (where solve.difficulty = 5)::bigint as level_5_solved,
      count(*) filter (where solve.difficulty is null)::bigint as unknown_solved
    from difficulty_ranked solve
    group by solve.user_id, solve.problem_type
  ),
  user_aggregates as (
    select
      aggregate.user_id,
      coalesce(max(aggregate.type_score) filter (where aggregate.problem_type = 'algorithm'), 0)::bigint as algorithm_score,
      coalesce(max(aggregate.type_score) filter (where aggregate.problem_type = 'sql'), 0)::bigint as sql_score,
      coalesce(max(aggregate.total_solved) filter (where aggregate.problem_type = 'algorithm'), 0)::bigint as algorithm_solved,
      coalesce(max(aggregate.total_solved) filter (where aggregate.problem_type = 'sql'), 0)::bigint as sql_solved
    from type_aggregates aggregate
    group by aggregate.user_id
  ),
  scores as (
    select
      profile.id as user_id,
      profile.handle,
      profile.nickname,
      profile.bio,
      profile.avatar_url,
      coalesce(selected.type_score, 0)::bigint as ranking_score,
      coalesce(aggregate.algorithm_score, 0)::bigint as algorithm_score,
      coalesce(aggregate.sql_score, 0)::bigint as sql_score,
      coalesce(aggregate.algorithm_solved, 0)::bigint as algorithm_solved,
      coalesce(aggregate.sql_solved, 0)::bigint as sql_solved,
      coalesce(selected.total_solved, 0)::bigint as total_solved,
      coalesce(selected.level_0_solved, 0)::bigint as level_0_solved,
      coalesce(selected.level_1_solved, 0)::bigint as level_1_solved,
      coalesce(selected.level_2_solved, 0)::bigint as level_2_solved,
      coalesce(selected.level_3_solved, 0)::bigint as level_3_solved,
      coalesce(selected.level_4_solved, 0)::bigint as level_4_solved,
      coalesce(selected.level_5_solved, 0)::bigint as level_5_solved,
      coalesce(selected.unknown_solved, 0)::bigint as unknown_solved
    from public.profiles profile
    left join user_aggregates aggregate on aggregate.user_id = profile.id
    left join type_aggregates selected on selected.user_id = profile.id
      and selected.problem_type = (select problem_type from selected_type)
    where profile.handle is not null
  ),
  ranked as (
    select
      row_number() over (
        order by score.ranking_score desc, score.total_solved desc, score.handle asc
      ) as ranking_position,
      score.*
    from scores score
  ),
  paging as (
    select count(*) as total_count,
      least(greatest(coalesce(page_number, 1), 1)::bigint, greatest((count(*) + 9) / 10, 1)) as page
    from ranked
  )
  select jsonb_build_object(
    'entries', coalesce((
      select jsonb_agg(to_jsonb(entry) order by entry.ranking_position)
      from ranked entry
      where entry.ranking_position > (paging.page - 1) * 10
        and entry.ranking_position <= paging.page * 10
    ), '[]'::jsonb),
    'viewer', (select to_jsonb(viewer) from ranked viewer where viewer.user_id = (select auth.uid())),
    'page', paging.page,
    'totalCount', paging.total_count
  )
  from paging
  where (select auth.uid()) is not null;
$$;

revoke execute on function public.dashboard_ranking_page(integer, text) from public, anon;
grant execute on function public.dashboard_ranking_page(integer, text) to authenticated;

commit;
