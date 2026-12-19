-- 서비스 흐름 점검에서 나온 DB 수정. 여러 번 실행해도 안전하다.
-- 함수 본문은 지금 DB에 있는 정의에서 해당 부분만 바꿔 다시 만든다(다른 내용은 덮어쓰지 않는다).
--  1) 비공개 방: 화면을 볼 권한도 참여 권한과 같은 1시간 기준(has_study_room_access)으로 맞춘다.
--     기한이 지나면 비밀번호 화면이 다시 나와, '참여하기'만 보이고 막히는 일이 없다.
--  2) 랭킹: 그 유형 문제를 하나도 안 푼 사람은 순위에서 뺀다(0점 1~3위 같은 일이 없게).
--  3) 스터디 진행도: (플랫폼, 문제 번호)로 센다. 같은 번호의 백준·프로그래머스 문제를 하나로 세지 않는다.
--  4) 목표 알림: 화면과 같이 주기 시작부터 센다(참여 시각 기준을 뺀다). 화면은 달성인데 알림은 0문제인 일이 없게.
--  5) 방장 넘기기. 넘긴 뒤에는 방을 나갈 수 있다.
--  6) 친구가 아닌 사람과는 1:1 대화 메시지를 보낼 수 없다(친구를 삭제하면 대화도 끊긴다).

do $$
declare
  fn regprocedure;
  def text;
  next_def text;
  target text;
begin
  -- 1) 비공개 방 열람 권한
  fn := 'public.study_room_detail(uuid)'::regprocedure;
  def := pg_get_functiondef(fn);
  next_def := regexp_replace(
    def,
    'exists\s*\(\s*select\s+1\s+from\s+(public\.)?study_room_access\s+access\s+where\s+access\.study_id\s*=\s*target_study\s+and\s+access\.user_id\s*=\s*current_user_id\s*\)',
    'public.has_study_room_access(target_study)'
  );
  if next_def = def and position('has_study_room_access(target_study)' in def) = 0 then
    raise exception 'study_room_detail: 비공개 방 열람 조건을 찾지 못했어요. 함수 정의를 확인해 주세요.';
  end if;
  execute next_def;

  -- 2) 랭킹에서 미풀이 제외
  fn := 'public.dashboard_ranking_page(integer, text)'::regprocedure;
  def := pg_get_functiondef(fn);
  if position('selected.user_id is not null' in def) = 0 then
    next_def := regexp_replace(
      def,
      'where\s+profile\.handle\s+is\s+not\s+null(\s*\)\s*,\s*ranked\s+as)',
      'where profile.handle is not null and selected.user_id is not null\1'
    );
    if next_def = def then
      raise exception 'dashboard_ranking_page: 순위 대상 조건을 찾지 못했어요. 함수 정의를 확인해 주세요.';
    end if;
    execute next_def;
  end if;

  -- 3) 스터디 진행도를 (플랫폼, 문제 번호)로 세기
  foreach target in array array[
    'public.study_daily_champions(uuid)',
    'public.claim_study_notifications(text)',
    'public.study_member_goal_progress(uuid)',
    'public.study_goal_history(uuid)',
    'public.study_room_detail(uuid)',
    'public.study_goal_history_page(uuid, integer, integer, text)'
  ] loop
    fn := to_regprocedure(target);
    if fn is null then
      raise notice '%: 함수가 없어 건너뛰어요.', target;
      continue;
    end if;
    def := pg_get_functiondef(fn);
    next_def := regexp_replace(def, 'count\(distinct (\w+)\.problem_id\)', 'count(distinct (\1.platform, \1.problem_id))', 'g');
    if next_def <> def then execute next_def; end if;
  end loop;

  -- 4) 목표 알림을 주기 시작부터 세기
  fn := 'public.claim_study_notifications(text)'::regprocedure;
  def := pg_get_functiondef(fn);
  next_def := regexp_replace(def, 'greatest\(\s*period\.period_start\s*,\s*member\.joined_at\s*\)', 'period.period_start', 'g');
  if next_def <> def then execute next_def; end if;

  -- 5) 방장은 넘긴 뒤 나갈 수 있다는 안내
  fn := 'public.leave_study_room(uuid)'::regprocedure;
  def := pg_get_functiondef(fn);
  next_def := replace(def, '방장은 방을 나갈 수 없어요. 스터디룸을 삭제해 주세요.', '방장은 다른 멤버에게 방장을 넘긴 뒤 나갈 수 있어요. 혼자라면 스터디룸을 삭제해 주세요.');
  if next_def <> def then execute next_def; end if;
end $$;

-- 5) 방장 넘기기
create or replace function public.transfer_study_room_ownership(target_study uuid, new_owner uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  if not exists(select 1 from study_rooms where id = target_study and owner_id = auth.uid()) then
    raise exception '방장만 방장을 넘길 수 있어요.';
  end if;
  if new_owner = auth.uid() then raise exception '이미 방장이에요.'; end if;
  if not exists(select 1 from study_members where study_id = target_study and user_id = new_owner) then
    raise exception '이 스터디룸 멤버에게만 넘길 수 있어요.';
  end if;
  update study_rooms set owner_id = new_owner where id = target_study;
  update study_members set role = case when user_id = new_owner then 'leader' else 'member' end
  where study_id = target_study and user_id in (auth.uid(), new_owner);
  update study_membership_history set role = case when user_id = new_owner then 'leader' else 'member' end
  where study_id = target_study and user_id in (auth.uid(), new_owner) and left_at is null;
end;
$$;
revoke execute on function public.transfer_study_room_ownership(uuid, uuid) from public, anon;
grant execute on function public.transfer_study_room_ownership(uuid, uuid) to authenticated;

-- 6) 1:1 대화는 친구 사이에서만 보낸다. 그룹 대화는 멤버면 보낸다.
create or replace function public.can_send_chat_message(target_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.chat_rooms room
    where room.id = target_room_id
      and (
        room.is_group
        or exists (
          select 1
          from public.chat_members other
          join public.friendships friendship
            on friendship.user_id = auth.uid() and friendship.friend_id = other.user_id
          where other.room_id = room.id and other.user_id <> auth.uid()
        )
      )
  );
$$;
revoke execute on function public.can_send_chat_message(uuid) from public, anon;
grant execute on function public.can_send_chat_message(uuid) to authenticated;

drop policy if exists "members send their own chat messages" on public.chat_messages;
create policy "members send their own chat messages" on public.chat_messages
  for insert to authenticated
  with check (sender_id = auth.uid() and public.is_chat_member(room_id) and public.can_send_chat_message(room_id));
