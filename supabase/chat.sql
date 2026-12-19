-- 1:1·그룹 채팅. 여러 번 실행해도 안전하다.

create table if not exists public.chat_rooms (
  id uuid primary key default gen_random_uuid(),
  name text check (name is null or char_length(name) between 1 and 40),
  is_group boolean not null,
  direct_key text unique,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  last_message_at timestamptz,
  constraint chat_rooms_direct_key check ((is_group and direct_key is null) or (not is_group and direct_key is not null))
);

create table if not exists public.chat_members (
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  -- 나가기는 행을 지우지 않고 left_at을 채운다. Realtime DELETE 이벤트는 RLS 없이 모든 구독자에게 가기 때문이다.
  left_at timestamptz,
  primary key (room_id, user_id)
);
create index if not exists chat_members_user_id on public.chat_members(user_id);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_room_created_at on public.chat_messages(room_id, created_at desc);

-- 클라이언트가 id/created_at을 임의로 넣지 못하게 고정한다.
create or replace function public.chat_messages_set_defaults()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.id := gen_random_uuid();
  new.created_at := now();
  return new;
end;
$$;
drop trigger if exists chat_messages_set_defaults on public.chat_messages;
create trigger chat_messages_set_defaults
  before insert on public.chat_messages
  for each row execute function public.chat_messages_set_defaults();

create or replace function public.chat_messages_touch_room()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.chat_rooms set last_message_at = new.created_at where id = new.room_id;
  -- 1:1 방을 숨긴 상대는 새 메시지가 오면 다시 보이게 한다.
  update public.chat_members member set left_at = null
  from public.chat_rooms room
  where room.id = new.room_id and not room.is_group
    and member.room_id = new.room_id and member.left_at is not null;
  return new;
end;
$$;
drop trigger if exists chat_messages_touch_room on public.chat_messages;
create trigger chat_messages_touch_room
  after insert on public.chat_messages
  for each row execute function public.chat_messages_touch_room();

-- RLS ---------------------------------------------------------------

create or replace function public.is_chat_member(target_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.chat_members
    where room_id = target_room_id and user_id = auth.uid() and left_at is null
  );
$$;
revoke execute on function public.is_chat_member(uuid) from public, anon;
grant execute on function public.is_chat_member(uuid) to authenticated;

-- 1:1 대화는 친구 사이에서만 보낸다. 그룹 대화는 멤버면 보낸다.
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

alter table public.chat_rooms enable row level security;
alter table public.chat_members enable row level security;
alter table public.chat_messages enable row level security;

drop policy if exists "chat rooms are visible to members" on public.chat_rooms;
create policy "chat rooms are visible to members" on public.chat_rooms
  for select to authenticated using (public.is_chat_member(id));

drop policy if exists "chat members are visible to room members" on public.chat_members;
create policy "chat members are visible to room members" on public.chat_members
  for select to authenticated using (public.is_chat_member(room_id));

drop policy if exists "chat messages are visible to members" on public.chat_messages;
create policy "chat messages are visible to members" on public.chat_messages
  for select to authenticated using (public.is_chat_member(room_id));

drop policy if exists "members send their own chat messages" on public.chat_messages;
create policy "members send their own chat messages" on public.chat_messages
  for insert to authenticated with check (sender_id = auth.uid() and public.is_chat_member(room_id) and public.can_send_chat_message(room_id));

-- RPC ---------------------------------------------------------------

create or replace function public.chat_display_name(target_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(nullif(nickname, ''), handle, '알 수 없음') from public.profiles where id = target_user_id;
$$;
revoke execute on function public.chat_display_name(uuid) from public, anon, authenticated;

create or replace function public.create_chat_room(member_ids uuid[], room_name text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  targets uuid[];
  clean_name text := nullif(btrim(coalesce(room_name, '')), '');
  room_key text;
  new_room_id uuid;
begin
  if current_user_id is null then
    raise exception '로그인이 필요해요.' using errcode = '42501';
  end if;

  select coalesce(array_agg(distinct id), '{}') into targets
  from unnest(coalesce(member_ids, '{}')) as ids(id)
  where id is not null and id <> current_user_id;

  if cardinality(targets) = 0 then
    raise exception '대화 상대를 선택해 주세요.';
  end if;
  if cardinality(targets) + 1 > 20 then
    raise exception '채팅방은 최대 20명까지 참여할 수 있어요.';
  end if;
  if exists (
    select 1 from unnest(targets) as t(id)
    where not exists (select 1 from public.friendships where user_id = current_user_id and friend_id = t.id)
  ) then
    raise exception '친구만 채팅에 초대할 수 있어요.';
  end if;
  if char_length(clean_name) > 40 then
    raise exception '채팅방 이름은 40자까지 입력할 수 있어요.';
  end if;

  if cardinality(targets) = 1 and clean_name is null then
    room_key := least(current_user_id, targets[1])::text || ':' || greatest(current_user_id, targets[1])::text;
    insert into public.chat_rooms (is_group, direct_key, created_by)
    values (false, room_key, current_user_id)
    on conflict (direct_key) do update set direct_key = excluded.direct_key
    returning id into new_room_id;
    insert into public.chat_members (room_id, user_id)
    values (new_room_id, current_user_id)
    on conflict (room_id, user_id) do update set left_at = null;
    insert into public.chat_members (room_id, user_id)
    values (new_room_id, targets[1])
    on conflict do nothing;
    return new_room_id;
  end if;

  insert into public.chat_rooms (name, is_group, created_by)
  values (clean_name, true, current_user_id)
  returning id into new_room_id;
  insert into public.chat_members (room_id, user_id)
  select new_room_id, id from unnest(targets || current_user_id) as ids(id);
  insert into public.chat_messages (room_id, sender_id, body)
  values (new_room_id, null, public.chat_display_name(current_user_id) || '님이 채팅방을 만들었어요.');
  return new_room_id;
end;
$$;

create or replace function public.invite_chat_members(target_room_id uuid, member_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  targets uuid[];
  room_is_group boolean;
  current_count integer;
begin
  if current_user_id is null then
    raise exception '로그인이 필요해요.' using errcode = '42501';
  end if;
  if not public.is_chat_member(target_room_id) then
    raise exception '채팅방 멤버가 아니에요.';
  end if;
  select is_group into room_is_group from public.chat_rooms where id = target_room_id for update;
  if not room_is_group then
    raise exception '1:1 채팅에는 초대할 수 없어요.';
  end if;

  select coalesce(array_agg(distinct id), '{}') into targets
  from unnest(coalesce(member_ids, '{}')) as ids(id)
  where id is not null
    and not exists (select 1 from public.chat_members where room_id = target_room_id and user_id = ids.id and left_at is null);
  if cardinality(targets) = 0 then
    return;
  end if;
  if exists (
    select 1 from unnest(targets) as t(id)
    where not exists (select 1 from public.friendships where user_id = current_user_id and friend_id = t.id)
  ) then
    raise exception '친구만 채팅에 초대할 수 있어요.';
  end if;
  select count(*) into current_count from public.chat_members where room_id = target_room_id and left_at is null;
  if current_count + cardinality(targets) > 20 then
    raise exception '채팅방은 최대 20명까지 참여할 수 있어요.';
  end if;

  insert into public.chat_members (room_id, user_id)
  select target_room_id, id from unnest(targets) as ids(id)
  on conflict (room_id, user_id) do update set left_at = null, joined_at = now(), last_read_at = now();
  insert into public.chat_messages (room_id, sender_id, body)
  select target_room_id, null,
    public.chat_display_name(current_user_id) || '님이 '
    || string_agg(public.chat_display_name(id), '님, ') || '님을 초대했어요.'
  from unnest(targets) as ids(id);
end;
$$;

create or replace function public.leave_chat_room(target_room_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  room_is_group boolean;
begin
  if current_user_id is null then
    raise exception '로그인이 필요해요.' using errcode = '42501';
  end if;
  if not public.is_chat_member(target_room_id) then
    raise exception '채팅방 멤버가 아니에요.';
  end if;
  select is_group into room_is_group from public.chat_rooms where id = target_room_id for update;

  if room_is_group then
    insert into public.chat_messages (room_id, sender_id, body)
    values (target_room_id, null, public.chat_display_name(current_user_id) || '님이 나갔어요.');
  end if;
  update public.chat_members set left_at = now(), last_read_at = now()
  where room_id = target_room_id and user_id = current_user_id;
end;
$$;

create or replace function public.rename_chat_room(target_room_id uuid, room_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  clean_name text := nullif(btrim(coalesce(room_name, '')), '');
begin
  if current_user_id is null then
    raise exception '로그인이 필요해요.' using errcode = '42501';
  end if;
  if not public.is_chat_member(target_room_id) then
    raise exception '채팅방 멤버가 아니에요.';
  end if;
  if not exists (select 1 from public.chat_rooms where id = target_room_id and is_group) then
    raise exception '1:1 채팅방은 이름을 바꿀 수 없어요.';
  end if;
  if char_length(clean_name) > 40 then
    raise exception '채팅방 이름은 40자까지 입력할 수 있어요.';
  end if;

  update public.chat_rooms set name = clean_name where id = target_room_id;
  insert into public.chat_messages (room_id, sender_id, body)
  values (target_room_id, null,
    case when clean_name is null
      then public.chat_display_name(current_user_id) || '님이 채팅방 이름을 지웠어요.'
      else public.chat_display_name(current_user_id) || '님이 채팅방 이름을 ''' || clean_name || '''(으)로 바꿨어요.'
    end);
end;
$$;

create or replace function public.mark_chat_read(target_room_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.chat_members set last_read_at = now()
  where room_id = target_room_id and user_id = auth.uid() and left_at is null;
$$;

create or replace function public.get_chat_rooms()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(room_json order by sort_at desc nulls last, created_at desc), '[]'::jsonb)
  from (
    select
      room.last_message_at as sort_at,
      room.created_at,
      jsonb_build_object(
        'id', room.id,
        'name', room.name,
        'is_group', room.is_group,
        'can_send', public.can_send_chat_message(room.id),
        'last_message_at', room.last_message_at,
        'members', (
          select jsonb_agg(jsonb_build_object(
            'id', profile.id,
            'handle', profile.handle,
            'nickname', profile.nickname,
            'avatar_url', profile.avatar_url,
            'joined_at', member.joined_at,
            'last_read_at', member.last_read_at
          ) order by member.joined_at)
          from public.chat_members member
          join public.profiles profile on profile.id = member.user_id
          where member.room_id = room.id and member.left_at is null
        ),
        'last_message', (
          select to_jsonb(message) from (
            select id, room_id, sender_id, body, created_at
            from public.chat_messages
            where room_id = room.id
            order by created_at desc
            limit 1
          ) message
        ),
        'unread_count', (
          select count(*) from public.chat_messages message
          where message.room_id = room.id
            and message.created_at > mine.last_read_at
            and message.sender_id is not null
            and message.sender_id <> mine.user_id
        )
      ) as room_json
    from public.chat_members mine
    join public.chat_rooms room on room.id = mine.room_id
    where mine.user_id = auth.uid()
      and mine.left_at is null
      and (room.is_group or room.last_message_at is not null)
  ) rooms;
$$;

revoke execute on function public.create_chat_room(uuid[], text) from public, anon;
revoke execute on function public.invite_chat_members(uuid, uuid[]) from public, anon;
revoke execute on function public.leave_chat_room(uuid) from public, anon;
revoke execute on function public.rename_chat_room(uuid, text) from public, anon;
revoke execute on function public.mark_chat_read(uuid) from public, anon;
revoke execute on function public.get_chat_rooms() from public, anon;
revoke execute on function public.chat_messages_touch_room() from public, anon, authenticated;
revoke execute on function public.chat_messages_set_defaults() from public, anon, authenticated;
grant execute on function public.create_chat_room(uuid[], text) to authenticated;
grant execute on function public.invite_chat_members(uuid, uuid[]) to authenticated;
grant execute on function public.leave_chat_room(uuid) to authenticated;
grant execute on function public.rename_chat_room(uuid, text) to authenticated;
grant execute on function public.mark_chat_read(uuid) to authenticated;
grant execute on function public.get_chat_rooms() to authenticated;

-- Realtime ----------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_messages'
  ) then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_members'
  ) then
    alter publication supabase_realtime add table public.chat_members;
  end if;
end;
$$;
