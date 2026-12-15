begin;

-- 1) 가입할 때 Google 프로필 사진 주소를 저장하지 않는다.
--    앱은 직접 올린 사진(avatars 저장소)만 보여 주므로(lib/profile.ts profileImageUrl) 저장해도 쓰이지 않는 개인 정보다.
--    schema.sql은 b38fb9d에서 이미 이렇게 바뀌었는데 운영 DB에는 반영되지 않았다. 이미 저장된 주소는 그대로 둔다.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, nickname, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    null
  ) on conflict (id) do nothing;
  return new;
end;
$$;

-- 2) 앱이 더 이상 부르지 않는 옛 함수를 지운다.
--    풀이 기록은 API가 직접 넣고(app/api/events/*), 목표 알림은 claim_study_notifications가,
--    스터디룸 목록은 난이도와 참여 중 필터가 있는 6인자 study_room_directory가 맡는다.
drop function if exists public.record_programmers_event(text, text, text, text, text, timestamptz, integer, timestamptz);
drop function if exists public.claim_study_goal_reminders();
drop function if exists public.study_room_directory(text, text, integer, integer);

commit;
