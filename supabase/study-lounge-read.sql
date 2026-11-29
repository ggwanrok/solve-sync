-- 스터디 라운지 안 읽음 표시. 여러 번 실행해도 안전하다.

alter table public.study_members
  add column if not exists lounge_last_read_at timestamptz not null default now();

create or replace function public.mark_study_lounge_read(target_study uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.study_members set lounge_last_read_at = now()
  where study_id = target_study and user_id = auth.uid();
$$;

-- 내가 멤버인 스터디 라운지 목록: 마지막 메시지, 내 안 읽은 수, 멤버 프로필.
create or replace function public.get_study_lounges()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(lounge_json order by sort_at desc nulls last, joined_at desc), '[]'::jsonb)
  from (
    select
      last_comment.created_at as sort_at,
      mine.joined_at,
      jsonb_build_object(
        'id', room.id,
        'name', room.name,
        'emoji', room.emoji,
        'last_comment', case when last_comment.id is null then null else jsonb_build_object(
          'id', last_comment.id,
          'author_id', last_comment.author_id,
          'message', last_comment.message,
          'created_at', last_comment.created_at
        ) end,
        'unread_count', (
          select count(*) from public.study_comments comment
          where comment.study_id = room.id
            and comment.created_at > mine.lounge_last_read_at
            and comment.author_id <> mine.user_id
        ),
        'members', (
          select jsonb_agg(jsonb_build_object(
            'id', profile.id,
            'handle', profile.handle,
            'nickname', profile.nickname,
            'avatar_url', profile.avatar_url
          ))
          from public.study_members member
          join public.profiles profile on profile.id = member.user_id
          where member.study_id = room.id
        )
      ) as lounge_json
    from public.study_members mine
    join public.study_rooms room on room.id = mine.study_id
    left join lateral (
      select id, author_id, message, created_at
      from public.study_comments
      where study_id = room.id
      order by created_at desc
      limit 1
    ) last_comment on true
    where mine.user_id = auth.uid()
  ) lounges;
$$;

revoke execute on function public.mark_study_lounge_read(uuid) from public, anon;
revoke execute on function public.get_study_lounges() from public, anon;
grant execute on function public.mark_study_lounge_read(uuid) to authenticated;
grant execute on function public.get_study_lounges() to authenticated;
