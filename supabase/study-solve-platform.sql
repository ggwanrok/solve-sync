begin;

-- 스터디 진행도 문제 목록이 플랫폼과 백준 티어를 함께 돌려준다. 반환 열이 바뀌어 함수를 다시 만든다.
drop function if exists public.study_member_period_solve_events(uuid, uuid, timestamptz);
create function public.study_member_period_solve_events(target_study uuid, target_user uuid, target_period_start timestamptz)
returns table(platform text, problem_id text, title text, url text, language text, problem_type text, difficulty smallint, tier smallint, accepted_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare
  target_period text;
  target_min_difficulty smallint;
  period_start timestamptz;
  period_end timestamptz;
begin
  if auth.uid() is null then raise exception '로그인이 필요합니다.' using errcode = '42501'; end if;
  if not public.is_study_member(target_study) then raise exception '스터디 멤버만 풀이 상세를 볼 수 있습니다.'; end if;
  select room.goal_period, room.min_difficulty into target_period, target_min_difficulty from study_rooms room where room.id = target_study;
  if target_period is null then raise exception '존재하지 않는 스터디룸입니다.'; end if;
  period_start := date_trunc(case when target_period = 'daily' then 'day' else 'week' end, target_period_start at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  period_end := (period_start at time zone 'Asia/Seoul' + case when target_period = 'daily' then interval '1 day' else interval '1 week' end) at time zone 'Asia/Seoul';
  if not exists(select 1 from study_membership_history history where history.study_id = target_study and history.user_id = target_user and history.joined_at < period_end and coalesce(history.left_at, 'infinity'::timestamptz) > period_start) then return; end if;
  return query select event.platform, event.problem_id, event.title, event.url, event.language, event.problem_type, event.difficulty, event.tier, event.accepted_at
  from solve_events event where event.user_id = target_user
    and coalesce(event.difficulty, 0) >= target_min_difficulty
    and event.accepted_at >= period_start and event.accepted_at < period_end
  order by event.accepted_at desc;
end;
$$;

revoke execute on function public.study_member_period_solve_events(uuid, uuid, timestamptz) from public, anon;
grant execute on function public.study_member_period_solve_events(uuid, uuid, timestamptz) to authenticated;

commit;
