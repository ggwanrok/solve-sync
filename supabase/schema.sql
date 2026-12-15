begin;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  handle text unique,
  nickname text not null default '',
  bio text not null default '',
  problem_memo_prompt_enabled boolean not null default false,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_handle_format check (handle is null or handle ~ '^[a-z0-9_]{3,20}$')
);

alter table public.profiles add column if not exists guide_completed_at timestamptz;
alter table public.profiles add column if not exists bio text not null default '';
alter table public.profiles add column if not exists problem_memo_prompt_enabled boolean not null default false;

alter table public.profiles drop constraint if exists profiles_bio_length;
alter table public.profiles add constraint profiles_bio_length check (char_length(bio) <= 40);

alter table public.profiles drop constraint if exists profiles_handle_format;
alter table public.profiles add constraint profiles_handle_format check (handle is null or handle ~ '^[a-z0-9_]{3,20}$');

create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint no_self_friend_request check (sender_id <> receiver_id)
);
create unique index if not exists friend_requests_pending_unique
  on public.friend_requests (least(sender_id, receiver_id), greatest(sender_id, receiver_id))
  where status = 'pending';

create table if not exists public.friendships (
  user_id uuid not null references public.profiles(id) on delete cascade,
  friend_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  constraint no_self_friendship check (user_id <> friend_id)
);

-- Each direction of a friendship has its own order. New friends stay at the end.
alter table public.friendships add column if not exists sort_order integer check (sort_order >= 0);

create or replace function public.reorder_friends(ordered_friend_ids uuid[])
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception '로그인이 필요해요.' using errcode = '42501';
  end if;
  if ordered_friend_ids is null
    or coalesce(array_ndims(ordered_friend_ids), 1) <> 1
    or array_position(ordered_friend_ids, null) is not null
    or cardinality(ordered_friend_ids) <> (select count(distinct id) from unnest(ordered_friend_ids) as ids(id)) then
    raise exception '친구 순서 정보가 올바르지 않아요.' using errcode = '22023';
  end if;

  -- Serialize saves and removals while changing only the caller's rows.
  perform 1 from public.friendships
  where user_id = current_user_id
  order by friend_id
  for update;

  if exists (
    select 1 from unnest(ordered_friend_ids) as ids(id)
    where not exists (
      select 1 from public.friendships
      where user_id = current_user_id and friend_id = ids.id
    )
  ) or exists (
    select 1 from public.friendships
    where user_id = current_user_id and not (friend_id = any(ordered_friend_ids))
  ) then
    return false;
  end if;

  update public.friendships as friendship
  set sort_order = ordered.position::integer
  from unnest(ordered_friend_ids) with ordinality as ordered(friend_id, position)
  where friendship.user_id = current_user_id and friendship.friend_id = ordered.friend_id;

  return true;
end;
$$;

revoke execute on function public.reorder_friends(uuid[]) from public, anon;
grant execute on function public.reorder_friends(uuid[]) to authenticated;

create table if not exists public.study_rooms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  description text not null default '' check (char_length(description) <= 100),
  emoji text not null default '🚀',
  weekly_goal integer not null default 7 check (weekly_goal between 1 and 100),
  max_members integer not null default 8 check (max_members between 2 and 50),
  is_private boolean not null default false,
  password_hash text,
  created_at timestamptz not null default now()
);
create index if not exists study_rooms_created_at_desc
  on public.study_rooms(created_at desc, id desc);

alter table public.study_rooms add column if not exists is_private boolean not null default false;
alter table public.study_rooms add column if not exists password_hash text;
alter table public.study_rooms add column if not exists goal_period text not null default 'weekly' check (goal_period in ('daily', 'weekly'));
alter table public.study_rooms add column if not exists goal_count integer not null default 7 check (goal_count between 1 and 100);
alter table public.study_rooms add column if not exists min_difficulty smallint not null default 0 check (min_difficulty between 0 and 5);

create table if not exists public.study_members (
  study_id uuid not null references public.study_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('leader','member')),
  notifications_enabled boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (study_id, user_id)
);

alter table public.study_members
  add column if not exists notifications_enabled boolean not null default false;

-- Each user controls the order of only their own joined study rooms.
alter table public.study_members
  add column if not exists sort_order integer check (sort_order >= 0);
create index if not exists study_members_user_order
  on public.study_members(user_id, sort_order, joined_at, study_id);

create or replace function public.reorder_joined_studies(ordered_study_ids uuid[])
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception '로그인이 필요해요.' using errcode = '42501';
  end if;
  if ordered_study_ids is null
    or coalesce(array_ndims(ordered_study_ids), 1) <> 1
    or array_position(ordered_study_ids, null) is not null
    or cardinality(ordered_study_ids) <> (select count(distinct id) from unnest(ordered_study_ids) as ids(id)) then
    raise exception '스터디룸 배치 정보가 올바르지 않아요.' using errcode = '22023';
  end if;

  perform 1 from public.study_members
  where user_id = current_user_id
  order by study_id
  for update;

  if exists (
    select 1 from unnest(ordered_study_ids) as ids(id)
    where not exists (
      select 1 from public.study_members
      where user_id = current_user_id and study_id = ids.id
    )
  ) or exists (
    select 1 from public.study_members
    where user_id = current_user_id and not (study_id = any(ordered_study_ids))
  ) then
    return false;
  end if;

  update public.study_members as membership
  set sort_order = ordered.position::integer
  from unnest(ordered_study_ids) with ordinality as ordered(study_id, position)
  where membership.user_id = current_user_id and membership.study_id = ordered.study_id;

  return true;
end;
$$;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  expiration_time timestamptz,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_id
  on public.push_subscriptions(user_id);

create table if not exists public.study_notifications (
  id uuid primary key default gen_random_uuid(),
  study_id uuid not null references public.study_rooms(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete cascade,
  type text not null check (type in ('goal_reminder', 'goal_missed', 'weekly_summary', 'period_summary', 'poke', 'mention')),
  title text not null check (char_length(title) between 1 and 120),
  body text not null check (char_length(body) between 1 and 300),
  url text not null,
  deduplication_key text not null unique,
  push_attempted_at timestamptz,
  pushed_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists study_notifications_recipient_created_at
  on public.study_notifications(recipient_id, created_at desc);
create index if not exists study_notifications_recipient_unread
  on public.study_notifications(recipient_id, created_at desc)
  where read_at is null;
create index if not exists study_notifications_poke_sender_created_at
  on public.study_notifications(sender_id, recipient_id, study_id, created_at desc)
  where type = 'poke';
create index if not exists study_notifications_pending_push
  on public.study_notifications(created_at)
  where pushed_at is null;

create table if not exists public.study_membership_history (
  id uuid primary key default gen_random_uuid(),
  study_id uuid not null references public.study_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('leader', 'member')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  check (left_at is null or left_at >= joined_at)
);
create unique index if not exists study_membership_history_active_unique
  on public.study_membership_history(study_id, user_id)
  where left_at is null;
create index if not exists study_membership_history_period_lookup
  on public.study_membership_history(study_id, joined_at, left_at);

insert into public.study_membership_history(study_id, user_id, role, joined_at)
select sm.study_id, sm.user_id, sm.role, sm.joined_at
from public.study_members sm
where not exists (
  select 1
  from public.study_membership_history history
  where history.study_id = sm.study_id
    and history.user_id = sm.user_id
    and history.left_at is null
);

create table if not exists public.study_comments (
  id uuid primary key default gen_random_uuid(),
  study_id uuid not null references public.study_rooms(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  message text not null check (char_length(message) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists study_comments_study_created_at
  on public.study_comments(study_id, created_at desc);

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'study_comments'
  ) then
    alter publication supabase_realtime add table public.study_comments;
  end if;
end;
$$;

create table if not exists public.study_room_access (
  study_id uuid not null references public.study_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  verified_at timestamptz not null default now(),
  primary key (study_id, user_id)
);

create table if not exists public.extension_connections (
  user_id uuid not null references public.profiles(id) on delete cascade,
  installation_id uuid not null default gen_random_uuid(),
  device_name text not null default '기존 기기' check (char_length(device_name) between 1 and 80),
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  primary key (user_id, installation_id)
);
create index if not exists extension_connections_user_created_at
  on public.extension_connections(user_id, created_at desc);

create or replace function public.enforce_extension_connection_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 0));

  if exists(
    select 1 from public.extension_connections connection
    where connection.user_id = new.user_id
      and connection.installation_id = new.installation_id
  ) then
    return new;
  end if;

  if (
    select count(*) from public.extension_connections connection
    where connection.user_id = new.user_id
  ) >= 5 then
    raise exception 'EXTENSION_CONNECTION_LIMIT_REACHED' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists extension_connections_limit on public.extension_connections;
create trigger extension_connections_limit
before insert on public.extension_connections
for each row execute function public.enforce_extension_connection_limit();

revoke execute on function public.enforce_extension_connection_limit() from public, anon, authenticated;

create table if not exists public.extension_connection_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  installation_id uuid not null,
  device_name text not null check (char_length(device_name) between 1 and 80),
  code_hash text not null unique,
  code_challenge text not null,
  redirect_uri text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists extension_connection_codes_expiry
  on public.extension_connection_codes(expires_at) where used_at is null;

create table if not exists public.solve_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform text not null default 'programmers',
  problem_id text not null,
  title text not null default '',
  url text not null,
  language text,
  problem_type text not null default 'algorithm' check (problem_type in ('algorithm', 'sql')),
  difficulty smallint check (difficulty between 0 and 5),
  tier smallint check (tier between 1 and 30),
  started_at timestamptz,
  duration_seconds integer,
  accepted_at timestamptz not null,
  received_at timestamptz not null default now(),
  source text not null default 'chrome-extension',
  unique(user_id, platform, problem_id)
);
create index if not exists solve_events_user_accepted_at
  on public.solve_events(user_id, accepted_at);
create index if not exists solve_events_user_problem_type_accepted_at
  on public.solve_events(user_id, problem_type, accepted_at desc);

create table if not exists public.problem_memos (
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform text not null default 'programmers',
  problem_id text not null,
  algorithm_tags text not null default '',
  approach text not null default '',
  solution_code text not null default '',
  difficulty_reason text not null default '',
  learnings text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, platform, problem_id),
  foreign key (user_id, platform, problem_id)
    references public.solve_events(user_id, platform, problem_id) on delete cascade,
  constraint problem_memos_algorithm_tags_length check (char_length(algorithm_tags) <= 300),
  constraint problem_memos_approach_length check (char_length(approach) <= 500),
  constraint problem_memos_solution_code_length check (char_length(solution_code) <= 10000),
  constraint problem_memos_difficulty_reason_length check (char_length(difficulty_reason) <= 500),
  constraint problem_memos_learnings_length check (char_length(learnings) <= 300)
);
create index if not exists problem_memos_user_updated_at
  on public.problem_memos(user_id, updated_at desc);

-- 복습 지정은 메모 작성 여부와 독립적으로 관리한다.
create table if not exists public.problem_reviews (
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform text not null default 'programmers',
  problem_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, platform, problem_id),
  foreign key (user_id, platform, problem_id)
    references public.solve_events(user_id, platform, problem_id) on delete cascade
);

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
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

create or replace function public.claim_handle(desired_handle text)
returns public.profiles language plpgsql security definer set search_path = public as $$
declare
  normalized text := regexp_replace(lower(trim(desired_handle)), '^@+', '');
  result public.profiles;
begin
  if normalized !~ '^[a-z0-9_]{3,20}$' then
    raise exception '아이디는 영문 소문자, 숫자, 밑줄 3~20자로 입력해 주세요.' using errcode = '22023';
  end if;
  insert into profiles (id, nickname)
  values (auth.uid(), '')
  on conflict (id) do nothing;
  update profiles set handle = normalized, nickname = normalized, updated_at = now()
  where id = auth.uid() and handle is null returning * into result;
  if result.id is null then
    select * into result from profiles where id = auth.uid();
  end if;
  return result;
exception when unique_violation then
  raise exception '이미 사용 중인 아이디예요.' using errcode = '23505';
end;
$$;

create or replace function public.is_handle_available(desired_handle text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare normalized text := regexp_replace(lower(trim(desired_handle)), '^@+', '');
begin
  if auth.uid() is null then
    raise exception '로그인이 필요해요.' using errcode = '42501';
  end if;
  if normalized !~ '^[a-z0-9_]{3,20}$' then
    return false;
  end if;
  return not exists(select 1 from profiles where handle = normalized);
end;
$$;

drop function if exists public.send_friend_request(text);
create function public.send_friend_request(target_handle text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  current_user_id uuid := auth.uid();
  target_id uuid;
  pending_request public.friend_requests;
begin
  if current_user_id is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  select id into target_id from profiles where handle = regexp_replace(lower(trim(target_handle)), '^@+', '');
  if target_id is null then return jsonb_build_object('status', 'not_found'); end if;
  if target_id = current_user_id then return jsonb_build_object('status', 'self'); end if;

  -- 같은 두 사용자의 요청/수락을 직렬화해 교차 요청과 수락 경합도 한 상태로 처리한다.
  perform pg_advisory_xact_lock(hashtextextended(
    least(current_user_id::text, target_id::text) || ':' || greatest(current_user_id::text, target_id::text),
    0
  ));

  if exists(select 1 from friendships where user_id = current_user_id and friend_id = target_id) then
    return jsonb_build_object('status', 'already_friends');
  end if;

  select * into pending_request
  from friend_requests
  where status = 'pending'
    and least(sender_id, receiver_id) = least(current_user_id, target_id)
    and greatest(sender_id, receiver_id) = greatest(current_user_id, target_id)
  for update;

  if pending_request.id is not null then
    return jsonb_build_object(
      'status', case when pending_request.sender_id = current_user_id then 'already_sent' else 'incoming_pending' end,
      'request_id', pending_request.id
    );
  end if;

  insert into friend_requests(sender_id, receiver_id)
  values(current_user_id, target_id)
  returning * into pending_request;

  return jsonb_build_object('status', 'sent', 'request_id', pending_request.id);
end;
$$;

create or replace function public.respond_friend_request(request_id uuid, accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  current_user_id uuid := auth.uid();
  req friend_requests;
begin
  if current_user_id is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;

  select * into req from friend_requests where id = request_id and receiver_id = current_user_id and status = 'pending';
  if req.id is null then raise exception '처리할 수 없는 친구 요청이에요.'; end if;

  perform pg_advisory_xact_lock(hashtextextended(
    least(req.sender_id::text, req.receiver_id::text) || ':' || greatest(req.sender_id::text, req.receiver_id::text),
    0
  ));

  select * into req from friend_requests where id = request_id and receiver_id = current_user_id and status = 'pending' for update;
  if req.id is null then raise exception '처리할 수 없는 친구 요청이에요.'; end if;
  update friend_requests set status = case when accept then 'accepted' else 'declined' end, responded_at = now() where id = req.id;
  if accept then
    insert into friendships(user_id, friend_id) values(req.sender_id, req.receiver_id),(req.receiver_id, req.sender_id) on conflict do nothing;
  end if;
end;
$$;

create or replace function public.cancel_friend_request(request_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  current_user_id uuid := auth.uid();
  req public.friend_requests;
  removed_rows integer;
begin
  if current_user_id is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;

  select * into req
  from public.friend_requests
  where id = request_id and sender_id = current_user_id and status = 'pending';
  if req.id is null then return false; end if;

  perform pg_advisory_xact_lock(hashtextextended(
    least(req.sender_id::text, req.receiver_id::text) || ':' || greatest(req.sender_id::text, req.receiver_id::text),
    0
  ));

  delete from public.friend_requests
  where id = request_id and sender_id = current_user_id and status = 'pending';
  get diagnostics removed_rows = row_count;
  return removed_rows > 0;
end;
$$;

create or replace function public.remove_friend(target_user uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  current_user_id uuid := auth.uid();
  removed_rows integer;
begin
  if current_user_id is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  if target_user is null or target_user = current_user_id then
    raise exception '삭제할 친구 정보가 올바르지 않아요.' using errcode = '22023';
  end if;

  delete from public.friendships
  where (user_id = current_user_id and friend_id = target_user)
     or (user_id = target_user and friend_id = current_user_id);
  get diagnostics removed_rows = row_count;
  return removed_rows > 0;
end;
$$;

create or replace function public.is_study_member(target_study uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from study_members where study_id = target_study and user_id = auth.uid());
$$;

create or replace function public.set_study_notifications(target_study uuid, enabled boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception '로그인이 필요해요.' using errcode = '42501';
  end if;
  if enabled and not exists(
    select 1 from public.push_subscriptions subscription
    where subscription.user_id = current_user_id
  ) then
    raise exception '먼저 브라우저 알림을 허용해 주세요.';
  end if;

  update public.study_members member
  set notifications_enabled = enabled
  where member.study_id = target_study and member.user_id = current_user_id;
  if not found then
    raise exception '참여 중인 스터디룸이 아니에요.';
  end if;
  return enabled;
end;
$$;

drop function if exists public.study_room_notification_settings(uuid);
create function public.study_room_notification_settings(target_study uuid)
returns table(user_id uuid, notifications_enabled boolean, last_poked_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception '로그인이 필요해요.' using errcode = '42501';
  end if;
  if not exists(
    select 1 from public.study_members member
    where member.study_id = target_study and member.user_id = auth.uid()
  ) then
    return;
  end if;

  return query
  select member.user_id, member.notifications_enabled, poke.last_poked_at
  from public.study_members member
  left join lateral (
    select max(notification.created_at) as last_poked_at
    from public.study_notifications notification
    where notification.type = 'poke'
      and notification.study_id = target_study
      and notification.sender_id = auth.uid()
      and notification.recipient_id = member.user_id
      and notification.created_at > now() - interval '10 minutes'
  ) poke on true
  where member.study_id = target_study
  order by member.joined_at, member.user_id;
end;
$$;

create or replace function public.create_study_poke(target_study uuid, target_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  target_room record;
  sender_enabled boolean;
  receiver_enabled boolean;
  sender_name text;
  day_start timestamptz;
  notification_id uuid := gen_random_uuid();
  notification_title text;
  notification_body text;
  notification_url text;
begin
  if current_user_id is null then
    raise exception '로그인이 필요해요.' using errcode = '42501';
  end if;
  if target_user is null or target_user = current_user_id then
    raise exception '자기 자신은 콕 찌를 수 없어요.' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('study-poke:' || least(current_user_id::text, target_user::text), 0)
  );
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('study-poke:' || greatest(current_user_id::text, target_user::text), 0)
  );

  select room.id, room.name
  into target_room
  from public.study_rooms room
  where room.id = target_study;
  if target_room.id is null then
    raise exception '존재하지 않는 스터디룸이에요.';
  end if;

  select member.notifications_enabled
  into sender_enabled
  from public.study_members member
  where member.study_id = target_study and member.user_id = current_user_id;
  if not found then
    raise exception '참여 중인 스터디룸이 아니에요.';
  end if;

  select member.notifications_enabled
  into receiver_enabled
  from public.study_members member
  where member.study_id = target_study and member.user_id = target_user;
  if not found then
    raise exception '상대방이 이 스터디에 참여하고 있지 않아요.';
  end if;
  if not sender_enabled or not receiver_enabled then
    raise exception '서로 이 스터디의 알림을 켜야 콕 찌를 수 있어요.';
  end if;
  if not exists(
    select 1 from public.push_subscriptions subscription
    where subscription.user_id = target_user
  ) then
    raise exception '상대방의 브라우저 알림 연결이 만료됐어요.';
  end if;

  if exists(
    select 1 from public.study_notifications notification
    where notification.type = 'poke'
      and notification.study_id = target_study
      and notification.sender_id = current_user_id
      and notification.recipient_id = target_user
      and notification.created_at > now() - interval '10 minutes'
  ) then
    raise exception '같은 멤버는 10분에 한 번만 콕 찌를 수 있어요.';
  end if;

  day_start := date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  if (
    select count(*) from public.study_notifications notification
    where notification.type = 'poke'
      and notification.sender_id = current_user_id
      and notification.created_at >= day_start
  ) >= 10 then
    raise exception '오늘 보낼 수 있는 콕 찌르기를 모두 사용했어요.';
  end if;
  if (
    select count(*) from public.study_notifications notification
    where notification.type = 'poke'
      and notification.recipient_id = target_user
      and notification.created_at >= day_start
  ) >= 5 then
    raise exception '상대방이 오늘 받을 수 있는 콕 찌르기를 모두 받았어요.';
  end if;

  select coalesce(nullif(trim(profile.nickname), ''), nullif(profile.handle, ''), '스터디원')
  into sender_name
  from public.profiles profile
  where profile.id = current_user_id;
  notification_title := target_room.name;
  notification_body := sender_name || '님이 회원님을 콕 찔렀어요.';
  notification_url := '/study/' || target_study::text;

  insert into public.study_notifications(
    id, study_id, recipient_id, sender_id, type, title, body, url, deduplication_key, push_attempted_at
  ) values (
    notification_id, target_study, target_user, current_user_id, 'poke', notification_title,
    notification_body, notification_url, 'poke:' || notification_id::text, now()
  );

  return jsonb_build_object(
    'id', notification_id,
    'recipientId', target_user,
    'title', notification_title,
    'body', notification_body,
    'url', notification_url
  );
end;
$$;

create or replace function public.claim_study_goal_reminders()
returns table(notification_id uuid, recipient_id uuid, title text, body text, url text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.study_notifications(
    study_id, recipient_id, type, title, body, url, deduplication_key
  )
  select
    candidate.study_id,
    candidate.user_id,
    'goal_reminder',
    candidate.room_name,
    '목표 마감까지 6시간 남았어요. 달성까지 ' || (candidate.goal_count - candidate.solved_count)::text || '문제 남았어요.',
    '/study/' || candidate.study_id::text,
    'goal-reminder:' || candidate.study_id::text || ':' || candidate.user_id::text || ':' || extract(epoch from candidate.period_start)::bigint::text
  from (
    select
      room.id as study_id,
      room.name as room_name,
      room.goal_count,
      member.user_id,
      period.period_start,
      coalesce(progress.solved_count, 0)::bigint as solved_count
    from public.study_rooms room
    join public.study_members member
      on member.study_id = room.id and member.notifications_enabled
    cross join lateral (
      select
        date_trunc(
          case when room.goal_period = 'daily' then 'day' else 'week' end,
          now() at time zone 'Asia/Seoul'
        ) at time zone 'Asia/Seoul' as period_start,
        (
          date_trunc(
            case when room.goal_period = 'daily' then 'day' else 'week' end,
            now() at time zone 'Asia/Seoul'
          ) + case when room.goal_period = 'daily' then interval '1 day' else interval '1 week' end
        ) at time zone 'Asia/Seoul' as period_end
    ) period
    left join lateral (
      select count(distinct event.problem_id)::bigint as solved_count
      from public.solve_events event
      where event.user_id = member.user_id
        and coalesce(event.difficulty, 0) >= room.min_difficulty
        and event.accepted_at >= period.period_start
        and event.accepted_at < period.period_end
    ) progress on true
    where now() >= period.period_end - interval '6 hours'
      and now() < period.period_end
      and coalesce(progress.solved_count, 0) < room.goal_count
      and exists(
        select 1 from public.push_subscriptions subscription
        where subscription.user_id = member.user_id
      )
  ) candidate
  on conflict(deduplication_key) do nothing;

  return query
  update public.study_notifications notification
  set push_attempted_at = now()
  where notification.type = 'goal_reminder'
    and notification.pushed_at is null
    and notification.created_at >= now() - interval '6 hours'
    and (
      notification.push_attempted_at is null
      or notification.push_attempted_at < now() - interval '30 minutes'
    )
    and exists(
      select 1 from public.push_subscriptions subscription
      where subscription.user_id = notification.recipient_id
    )
  returning notification.id, notification.recipient_id, notification.title, notification.body, notification.url;
end;
$$;

drop function if exists public.my_study_notifications(integer);
create function public.my_study_notifications(result_limit integer default 30)
returns table(id uuid, study_id uuid, type text, title text, body text, url text, created_at timestamptz, read_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  return query
  select notification.id, notification.study_id, notification.type, notification.title,
    notification.body, notification.url, notification.created_at, notification.read_at
  from public.study_notifications notification
  where notification.recipient_id = auth.uid()
  order by notification.created_at desc, notification.id desc
  limit greatest(1, least(coalesce(result_limit, 30), 50));
end;
$$;

create or replace function public.unread_study_notification_count()
returns integer language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null then 0 else count(*)::integer end
  from public.study_notifications notification
  where notification.recipient_id = auth.uid() and notification.read_at is null;
$$;

create or replace function public.mark_study_notifications_read(target_notification uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare updated_count integer;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  update public.study_notifications notification set read_at = now()
  where notification.recipient_id = auth.uid() and notification.read_at is null
    and (target_notification is null or notification.id = target_notification);
  get diagnostics updated_count = row_count;
  return updated_count;
end;
$$;

drop function if exists public.study_daily_champions(uuid);
create function public.study_daily_champions(target_study uuid)
returns table(user_id uuid, handle text, nickname text, avatar_url text, solved_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  if not exists(select 1 from public.study_members member where member.study_id = target_study and member.user_id = auth.uid()) then return; end if;
  return query
  with member_solves as (
    select member.user_id, count(distinct event.problem_id)::bigint as solved_count
    from public.study_members member
    left join public.solve_events event on event.user_id = member.user_id
      and event.accepted_at >= (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')
      and event.accepted_at < ((date_trunc('day', now() at time zone 'Asia/Seoul') + interval '1 day') at time zone 'Asia/Seoul')
    where member.study_id = target_study group by member.user_id
  ), ranked_members as (
    select member_solves.*, dense_rank() over(order by member_solves.solved_count desc) as solve_rank
    from member_solves
  )
  select profile.id, profile.handle, profile.nickname, profile.avatar_url, ranked_members.solved_count
  from ranked_members
  join public.profiles profile on profile.id = ranked_members.user_id
  where ranked_members.solve_rank = 1 and ranked_members.solved_count > 0
  order by coalesce(nullif(trim(profile.nickname), ''), profile.handle), profile.id;
end;
$$;

drop function if exists public.claim_study_notifications();
drop function if exists public.claim_study_notifications(text);
create function public.claim_study_notifications(notification_phase text default 'reminder')
returns table(notification_id uuid, recipient_id uuid, notification_type text, title text, body text, url text)
language plpgsql security definer set search_path = '' as $$
declare
  local_run_at timestamp := now() at time zone 'Asia/Seoul';
begin
  if notification_phase not in ('reminder', 'briefing') then
    raise exception '알림 실행 단계를 확인해 주세요.' using errcode = '22023';
  end if;

  if notification_phase = 'reminder' then
    insert into public.study_notifications(study_id, recipient_id, type, title, body, url, deduplication_key)
    select candidate.study_id, candidate.user_id, 'goal_reminder', candidate.room_name,
      '목표 마감까지 6시간 남았어요. 달성까지 ' || (candidate.goal_count - candidate.solved_count)::text || '문제 남았어요.',
      '/study/' || candidate.study_id::text,
      'goal-reminder:' || candidate.study_id::text || ':' || candidate.user_id::text || ':' || extract(epoch from candidate.period_start)::bigint::text
    from (
      select room.id as study_id, room.name as room_name, room.goal_count, member.user_id,
        period.period_start, period.period_end, coalesce(progress.solved_count, 0)::bigint as solved_count
      from public.study_rooms room
      join public.study_members member on member.study_id = room.id
      cross join lateral (
        select date_trunc(case when room.goal_period = 'daily' then 'day' else 'week' end, local_run_at) at time zone 'Asia/Seoul' as period_start,
          (date_trunc(case when room.goal_period = 'daily' then 'day' else 'week' end, local_run_at)
            + case when room.goal_period = 'daily' then interval '1 day' else interval '1 week' end) at time zone 'Asia/Seoul' as period_end
      ) period
      left join lateral (
        select count(distinct event.problem_id)::bigint as solved_count
        from public.solve_events event
        where event.user_id = member.user_id and coalesce(event.difficulty, 0) >= room.min_difficulty
          and event.accepted_at >= greatest(period.period_start, member.joined_at) and event.accepted_at < period.period_end
      ) progress on true
      where member.joined_at < period.period_end and room.created_at < period.period_end
    ) candidate
    where now() >= candidate.period_end - interval '6 hours' and now() < candidate.period_end
      and candidate.solved_count < candidate.goal_count
    on conflict(deduplication_key) do nothing;
  else
    insert into public.study_notifications(study_id, recipient_id, type, title, body, url, deduplication_key)
    select candidate.study_id, candidate.user_id, 'goal_missed', candidate.room_name,
      '지난 ' || case when candidate.goal_period = 'daily' then '하루' else '주' end ||
        ' 목표를 달성하지 못했어요. ' || candidate.goal_count::text || '문제 중 ' || candidate.solved_count::text || '문제를 해결했어요.',
      '/study/' || candidate.study_id::text,
      'goal-missed:' || candidate.study_id::text || ':' || candidate.user_id::text || ':' || extract(epoch from candidate.period_start)::bigint::text
    from (
      select room.id as study_id, room.name as room_name, room.goal_period, room.goal_count,
        member.user_id, period.period_start, period.period_end, coalesce(progress.solved_count, 0)::bigint as solved_count
      from public.study_rooms room
      join public.study_members member on member.study_id = room.id
      cross join lateral (
        select (date_trunc(case when room.goal_period = 'daily' then 'day' else 'week' end, local_run_at)
            - case when room.goal_period = 'daily' then interval '1 day' else interval '1 week' end) at time zone 'Asia/Seoul' as period_start,
          date_trunc(case when room.goal_period = 'daily' then 'day' else 'week' end, local_run_at) at time zone 'Asia/Seoul' as period_end
      ) period
      left join lateral (
        select count(distinct event.problem_id)::bigint as solved_count
        from public.solve_events event
        where event.user_id = member.user_id and coalesce(event.difficulty, 0) >= room.min_difficulty
          and event.accepted_at >= greatest(period.period_start, member.joined_at) and event.accepted_at < period.period_end
      ) progress on true
      where (room.goal_period = 'daily'
          or (room.goal_period = 'weekly' and extract(isodow from local_run_at) = 1))
        and member.joined_at < period.period_end and room.created_at < period.period_end
    ) candidate
    where candidate.solved_count < candidate.goal_count
    on conflict(deduplication_key) do nothing;
  end if;

  return query
  update public.study_notifications notification set push_attempted_at = now()
  where ((notification_phase = 'reminder' and notification.type = 'goal_reminder')
      or (notification_phase = 'briefing' and notification.type = 'goal_missed'))
    and notification.pushed_at is null and notification.created_at >= now() - interval '12 hours'
    and (notification.push_attempted_at is null or notification.push_attempted_at < now() - interval '30 minutes')
    and exists(select 1 from public.study_members member where member.study_id = notification.study_id
      and member.user_id = notification.recipient_id and member.notifications_enabled)
    and exists(select 1 from public.push_subscriptions subscription where subscription.user_id = notification.recipient_id)
  returning notification.id, notification.recipient_id, notification.type,
    notification.title, notification.body, notification.url;
end;
$$;

drop function if exists public.study_room_directory(text, text, integer, integer);

create or replace function public.study_room_directory(
  directory_field text default 'title',
  directory_query text default '',
  page_number integer default 1,
  page_size integer default 12,
  difficulty_levels integer[] default array[0, 1, 2, 3, 4, 5],
  joined_only boolean default false
)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  current_user_id uuid := auth.uid();
  normalized_field text := case when directory_field in ('title', 'description', 'owner') then directory_field else 'title' end;
  normalized_query text := trim(coalesce(directory_query, ''));
  search_pattern text;
  safe_page integer := greatest(1, coalesce(page_number, 1));
  safe_page_size integer := greatest(1, least(coalesce(page_size, 12), 50));
  result jsonb;
begin
  if current_user_id is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;

  search_pattern := '%' || replace(replace(replace(normalized_query, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') || '%';

  with matching_rooms as (
    select
      room.id,
      room.owner_id,
      room.name,
      room.description,
      room.goal_period,
      room.goal_count,
      room.min_difficulty,
      room.is_private,
      room.created_at,
      owner.handle as owner_handle,
      owner.nickname as owner_nickname,
      current_member.sort_order as joined_sort_order,
      current_member.joined_at as joined_at
    from study_rooms room
    join profiles owner on owner.id = room.owner_id
    left join study_members current_member
      on current_member.study_id = room.id and current_member.user_id = current_user_id
    where room.min_difficulty = any(coalesce(difficulty_levels, array[0, 1, 2, 3, 4, 5]))
      and (not coalesce(joined_only, false) or current_member.user_id is not null)
      and (normalized_query = '' or case normalized_field
        when 'description' then room.description
        when 'owner' then concat_ws(' ', owner.nickname, owner.handle)
        else room.name
      end ilike search_pattern escape E'\\')
  ),
  paged_rooms as (
    select *
    from matching_rooms
    order by
      case when coalesce(joined_only, false) then joined_sort_order end asc nulls last,
      case when coalesce(joined_only, false) then joined_at end asc nulls last,
      case when coalesce(joined_only, false) then id end asc,
      case when not coalesce(joined_only, false) then created_at end desc,
      case when not coalesce(joined_only, false) then id end desc
    limit safe_page_size
    offset (safe_page - 1) * safe_page_size
  ),
  directory_rows as (
    select
      room.*,
      coalesce(member_stats.member_count, 0) as member_count,
      coalesce(member_stats.is_joined, false) as is_joined
    from paged_rooms room
    left join lateral (
      select
        count(*)::bigint as member_count,
        coalesce(bool_or(member.user_id = current_user_id), false) as is_joined
      from study_members member
      where member.study_id = room.id
    ) member_stats on true
  )
  select jsonb_build_object(
    'rooms', coalesce((select jsonb_agg(to_jsonb(directory_rows) order by
      case when coalesce(joined_only, false) then joined_sort_order end asc nulls last,
      case when coalesce(joined_only, false) then joined_at end asc nulls last,
      case when coalesce(joined_only, false) then id end asc,
      case when not coalesce(joined_only, false) then created_at end desc,
      case when not coalesce(joined_only, false) then id end desc
    ) from directory_rows), '[]'::jsonb),
    'total', (select count(*) from matching_rooms),
    'page', safe_page,
    'pageSize', safe_page_size
  ) into result;

  return result;
end;
$$;

create or replace function public.has_study_room_access(target_study uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(
    select 1 from study_room_access
    where study_id = target_study and user_id = auth.uid() and verified_at > now() - interval '1 hour'
  );
$$;

create or replace function public.verify_study_room_password(target_study uuid, provided_password text)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare stored_hash text;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  select password_hash into stored_hash from study_rooms where id = target_study and is_private;
  if stored_hash is null or extensions.crypt(provided_password, stored_hash) <> stored_hash then return false; end if;
  insert into study_room_access(study_id, user_id, verified_at) values(target_study, auth.uid(), now())
  on conflict(study_id, user_id) do update set verified_at = excluded.verified_at;
  return true;
end;
$$;

create or replace function public.join_study_room(target_study uuid)
returns void language plpgsql security definer set search_path = public as $$
declare target_room study_rooms;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  select * into target_room from study_rooms where id = target_study;
  if target_room.id is null then raise exception '존재하지 않는 스터디룸이에요.'; end if;
  if target_room.is_private and not public.has_study_room_access(target_study) then raise exception '비밀번호 확인이 필요해요.'; end if;
  insert into study_members(study_id, user_id, role) values(target_study, auth.uid(), 'member') on conflict do nothing;
  insert into study_membership_history(study_id, user_id, role) values(target_study, auth.uid(), 'member')
  on conflict (study_id, user_id) where left_at is null do nothing;
end;
$$;

create or replace function public.update_study_room(
  target_study uuid,
  room_name text,
  room_description text,
  room_is_private boolean,
  room_password text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  current_user_id uuid := auth.uid();
  target_room public.study_rooms%rowtype;
begin
  if current_user_id is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  if room_name is null or char_length(trim(room_name)) not between 1 and 30 then
    raise exception '스터디룸 이름은 1~30자로 입력해 주세요.' using errcode = '22023';
  end if;
  if char_length(coalesce(room_description, '')) > 100 then
    raise exception '소개는 100자 이하로 입력해 주세요.' using errcode = '22023';
  end if;
  if room_is_private is null then raise exception '공개 설정을 확인해 주세요.' using errcode = '22023'; end if;

  select * into target_room from public.study_rooms
  where id = target_study and owner_id = current_user_id
  for update;
  if target_room.id is null then
    raise exception '방장만 스터디룸 설정을 변경할 수 있어요.' using errcode = '42501';
  end if;
  -- 공개에서 비공개로 바꿀 때는 비밀번호가 반드시 필요하고, 비공개를 유지할 때는 주면 새 비밀번호로 바꾼다.
  if room_is_private
    and (room_password is not null or not target_room.is_private)
    and (room_password is null or char_length(room_password) not between 8 and 50) then
    raise exception '비공개방 비밀번호는 8~50자로 입력해 주세요.' using errcode = '22023';
  end if;

  update public.study_rooms set
    name = trim(room_name),
    description = trim(coalesce(room_description, '')),
    is_private = room_is_private,
    password_hash = case
      when not room_is_private then null
      when room_password is not null then extensions.crypt(room_password, extensions.gen_salt('bf'))
      else target_room.password_hash
    end
  where id = target_study and owner_id = current_user_id;

  -- 공개 여부가 바뀌거나 비밀번호를 바꾸면 기존 비밀번호로 받은 열람 권한을 지운다.
  if target_room.is_private <> room_is_private or (room_is_private and room_password is not null) then
    delete from public.study_room_access where study_id = target_study;
  end if;
end;
$$;

create or replace function public.delete_study_room(target_study uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  if not exists(select 1 from study_rooms where id = target_study and owner_id = auth.uid()) then raise exception '방장만 스터디룸을 삭제할 수 있어요.'; end if;
  delete from study_rooms where id = target_study and owner_id = auth.uid();
end;
$$;

create or replace function public.leave_study_room(target_study uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  if exists(select 1 from study_rooms where id = target_study and owner_id = auth.uid()) then raise exception '방장은 방을 나갈 수 없어요. 스터디룸을 삭제해 주세요.'; end if;
  if not exists(select 1 from study_members where study_id = target_study and user_id = auth.uid()) then raise exception '참여 중인 스터디룸이 아니에요.'; end if;
  update study_membership_history set left_at = now()
  where study_id = target_study and user_id = auth.uid() and left_at is null;
  delete from study_members where study_id = target_study and user_id = auth.uid();
end;
$$;

create or replace function public.study_member_goal_progress(target_study uuid)
returns table(user_id uuid, solved_count bigint)
language plpgsql security definer set search_path = public as $$
declare target_period text; target_min_difficulty smallint;
begin
  if not public.is_study_member(target_study) then raise exception '스터디 멤버만 진행 현황을 볼 수 있어요.'; end if;
  select goal_period, min_difficulty into target_period, target_min_difficulty from study_rooms where id = target_study;
  return query
  select sm.user_id, count(distinct se.problem_id)::bigint
  from study_members sm
  left join solve_events se on se.user_id = sm.user_id
    and coalesce(se.difficulty, 0) >= target_min_difficulty
    and se.accepted_at >= case
      when target_period = 'daily' then (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')
      else (date_trunc('week', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')
    end
  where sm.study_id = target_study
  group by sm.user_id;
end;
$$;

drop function if exists public.create_study_room(text, text, integer, text);
drop function if exists public.create_study_room(text, text, integer, text, text);
drop function if exists public.create_study_room(text, text, integer, text, text, integer);
create function public.create_study_room(room_name text, room_description text, room_goal_count integer, room_password text default null, room_goal_period text default 'weekly', room_min_difficulty integer default 0)
returns uuid language plpgsql security definer set search_path = public as $$
declare room_id uuid;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  if char_length(trim(room_name)) not between 1 and 30 then raise exception '스터디룸 이름은 1~30자로 입력해 주세요.'; end if;
  if char_length(coalesce(room_description, '')) > 100 then raise exception '소개는 100자 이하로 입력해 주세요.'; end if;
  if room_goal_period not in ('daily', 'weekly') then raise exception '목표 주기를 확인해 주세요.'; end if;
  if room_goal_count not between 1 and 100 then raise exception '목표 문제 수를 확인해 주세요.'; end if;
  if room_min_difficulty is null or room_min_difficulty not between 0 and 5 then raise exception '목표 난이도를 확인해 주세요.'; end if;
  if room_password is not null and char_length(room_password) < 8 then raise exception '비밀번호는 8자 이상 입력해 주세요.'; end if;
  insert into study_rooms(owner_id, name, description, weekly_goal, goal_period, goal_count, min_difficulty, max_members, is_private, password_hash)
  values(auth.uid(), trim(room_name), trim(coalesce(room_description, '')), case when room_goal_period = 'daily' then room_goal_count * 7 else room_goal_count end, room_goal_period, room_goal_count, room_min_difficulty, 50, room_password is not null, case when room_password is null then null else extensions.crypt(room_password, extensions.gen_salt('bf')) end)
  returning id into room_id;
  insert into study_members(study_id, user_id, role) values(room_id, auth.uid(), 'leader');
  insert into study_membership_history(study_id, user_id, role) values(room_id, auth.uid(), 'leader');
  return room_id;
end;
$$;

create or replace function public.study_goal_history(target_study uuid)
returns table(
  period_start timestamptz,
  period_end timestamptz,
  period_number bigint,
  user_id uuid,
  role text,
  handle text,
  nickname text,
  avatar_url text,
  solved_count bigint
)
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  if not public.is_study_member(target_study) then raise exception '스터디 멤버만 지난 기록을 볼 수 있어요.'; end if;

  return query
  with target_room as (
    select sr.created_at, sr.goal_period
    from study_rooms sr
    where sr.id = target_study
  ),
  periods as (
    select
      generated.period_local at time zone 'Asia/Seoul' as period_start,
      (generated.period_local + case when room.goal_period = 'daily' then interval '1 day' else interval '1 week' end) at time zone 'Asia/Seoul' as period_end,
      row_number() over (order by generated.period_local) as period_number
    from target_room room
    cross join lateral generate_series(
      date_trunc(case when room.goal_period = 'daily' then 'day' else 'week' end, room.created_at at time zone 'Asia/Seoul'),
      date_trunc(case when room.goal_period = 'daily' then 'day' else 'week' end, now() at time zone 'Asia/Seoul')
        - case when room.goal_period = 'daily' then interval '1 day' else interval '1 week' end,
      case when room.goal_period = 'daily' then interval '1 day' else interval '1 week' end
    ) as generated(period_local)
  )
  select
    periods.period_start,
    periods.period_end,
    periods.period_number,
    history.user_id,
    history.role,
    profile.handle,
    profile.nickname,
    profile.avatar_url,
    count(distinct event.problem_id)::bigint as solved_count
  from periods
  join study_membership_history history
    on history.study_id = target_study
    and history.joined_at < periods.period_end
    and coalesce(history.left_at, 'infinity'::timestamptz) > periods.period_start
  join profiles profile on profile.id = history.user_id
  left join solve_events event
    on event.user_id = history.user_id
    and event.accepted_at >= periods.period_start
    and event.accepted_at < periods.period_end
  group by periods.period_start, periods.period_end, periods.period_number,
    history.user_id, history.role, profile.handle, profile.nickname, profile.avatar_url
  order by periods.period_start desc, profile.nickname, profile.handle;
end;
$$;

create or replace function public.study_member_solve_events(target_study uuid)
returns table(
  period_start timestamptz,
  period_end timestamptz,
  is_current boolean,
  user_id uuid,
  problem_id text,
  title text,
  url text,
  language text,
  accepted_at timestamptz
)
language plpgsql security definer set search_path = public as $$
declare target_period text;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  if not public.is_study_member(target_study) then raise exception '스터디 멤버만 풀이 상세를 볼 수 있어요.'; end if;

  select room.goal_period into target_period
  from study_rooms room
  where room.id = target_study;

  return query
  with periodized_events as (
    select
      event.user_id,
      event.problem_id,
      event.title,
      event.url,
      event.language,
      event.accepted_at,
      date_trunc(case when target_period = 'daily' then 'day' else 'week' end, event.accepted_at at time zone 'Asia/Seoul') as period_local
    from solve_events event
  )
  select
    event.period_local at time zone 'Asia/Seoul' as period_start,
    (event.period_local + case when target_period = 'daily' then interval '1 day' else interval '1 week' end) at time zone 'Asia/Seoul' as period_end,
    now() >= (event.period_local at time zone 'Asia/Seoul')
      and now() < ((event.period_local + case when target_period = 'daily' then interval '1 day' else interval '1 week' end) at time zone 'Asia/Seoul') as is_current,
    event.user_id,
    event.problem_id,
    event.title,
    event.url,
    event.language,
    event.accepted_at
  from periodized_events event
  where exists (
    select 1
    from study_membership_history history
    where history.study_id = target_study
      and history.user_id = event.user_id
      and history.joined_at < ((event.period_local + case when target_period = 'daily' then interval '1 day' else interval '1 week' end) at time zone 'Asia/Seoul')
      and coalesce(history.left_at, 'infinity'::timestamptz) > (event.period_local at time zone 'Asia/Seoul')
  )
  order by event.accepted_at desc;
end;
$$;

create or replace function public.study_room_detail(target_study uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  current_user_id uuid := auth.uid();
  target_room study_rooms;
  is_member boolean;
  can_view boolean;
  period_unit text;
  period_step interval;
  current_period_local timestamp;
  current_period_start timestamptz;
  current_period_end timestamptz;
  members_json jsonb := '[]'::jsonb;
  progress_json jsonb := '[]'::jsonb;
begin
  if current_user_id is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  select * into target_room from study_rooms where id = target_study;
  if target_room.id is null then return jsonb_build_object('room', null); end if;
  select exists(select 1 from study_members member where member.study_id = target_study and member.user_id = current_user_id) into is_member;
  can_view := not target_room.is_private or is_member or exists(select 1 from study_room_access access where access.study_id = target_study and access.user_id = current_user_id);
  if not can_view then
    return jsonb_build_object('room', jsonb_build_object('id', target_room.id, 'name', target_room.name, 'isPrivate', true), 'members', '[]'::jsonb, 'progress', '[]'::jsonb, 'isMember', false, 'canView', false, 'currentPeriod', null);
  end if;
  period_unit := case when target_room.goal_period = 'daily' then 'day' else 'week' end;
  period_step := case when target_room.goal_period = 'daily' then interval '1 day' else interval '1 week' end;
  current_period_local := date_trunc(period_unit, now() at time zone 'Asia/Seoul');
  current_period_start := current_period_local at time zone 'Asia/Seoul';
  current_period_end := (current_period_local + period_step) at time zone 'Asia/Seoul';
  select coalesce(jsonb_agg(jsonb_build_object('userId', member.user_id, 'role', member.role, 'joinedAt', member.joined_at, 'profile', jsonb_build_object('handle', profile.handle, 'nickname', profile.nickname, 'avatar_url', profile.avatar_url)) order by member.joined_at, member.user_id), '[]'::jsonb)
  into members_json from study_members member join profiles profile on profile.id = member.user_id where member.study_id = target_study;
  if is_member then
    select coalesce(jsonb_agg(jsonb_build_object('userId', progress.user_id, 'solvedCount', progress.solved_count) order by progress.user_id), '[]'::jsonb)
    into progress_json from (
      select member.user_id, count(distinct event.problem_id)::bigint as solved_count
      from study_members member
      left join solve_events event on event.user_id = member.user_id
        and coalesce(event.difficulty, 0) >= target_room.min_difficulty
        and event.accepted_at >= current_period_start and event.accepted_at < current_period_end
      where member.study_id = target_study group by member.user_id
    ) progress;
  end if;
  return jsonb_build_object(
    'room', jsonb_build_object('id', target_room.id, 'ownerId', target_room.owner_id, 'name', target_room.name, 'description', target_room.description, 'goalPeriod', target_room.goal_period, 'goalCount', target_room.goal_count, 'minDifficulty', target_room.min_difficulty, 'isPrivate', target_room.is_private),
    'members', members_json, 'progress', progress_json, 'isMember', is_member, 'canView', true,
    'currentPeriod', jsonb_build_object('start', current_period_start, 'end', current_period_end)
  );
end;
$$;

create or replace function public.study_goal_history_page(target_study uuid, page_number integer default 1, page_size integer default 5, history_order text default 'newest')
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  target_room record;
  period_unit text;
  period_step interval;
  first_period_local timestamp;
  current_period_local timestamp;
  total_periods integer;
  safe_page integer := greatest(1, coalesce(page_number, 1));
  safe_page_size integer := greatest(1, least(coalesce(page_size, 5), 10));
  safe_order text := case when history_order = 'oldest' then 'oldest' else 'newest' end;
  start_position integer;
  result jsonb;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  if not public.is_study_member(target_study) then raise exception '스터디 멤버만 지난 기록을 볼 수 있어요.'; end if;
  select room.created_at, room.goal_period, room.min_difficulty into target_room from study_rooms room where room.id = target_study;
  if target_room.created_at is null then raise exception '존재하지 않는 스터디룸이에요.'; end if;
  period_unit := case when target_room.goal_period = 'daily' then 'day' else 'week' end;
  period_step := case when target_room.goal_period = 'daily' then interval '1 day' else interval '1 week' end;
  first_period_local := date_trunc(period_unit, target_room.created_at at time zone 'Asia/Seoul');
  current_period_local := date_trunc(period_unit, now() at time zone 'Asia/Seoul');
  total_periods := greatest(0, floor(extract(epoch from (current_period_local - first_period_local)) / extract(epoch from period_step))::integer);
  start_position := (safe_page - 1) * safe_page_size;
  with page_positions as (
    select position from generate_series(start_position, least(total_periods - 1, start_position + safe_page_size - 1)) position
  ), periods as (
    select case when safe_order = 'oldest' then total_periods - position else position + 1 end as period_offset from page_positions
  ), period_bounds as (
    select (current_period_local - period_step * period_offset) at time zone 'Asia/Seoul' as period_start,
      (current_period_local - period_step * period_offset + period_step) at time zone 'Asia/Seoul' as period_end,
      total_periods - period_offset + 1 as period_number from periods
  ), history_rows as (
    select period.period_start, period.period_end, period.period_number, history.user_id, history.role,
      profile.handle, profile.nickname, profile.avatar_url, count(distinct event.problem_id)::bigint as solved_count
    from period_bounds period
    join study_membership_history history on history.study_id = target_study and history.joined_at < period.period_end and coalesce(history.left_at, 'infinity'::timestamptz) > period.period_start
    join profiles profile on profile.id = history.user_id
    left join solve_events event on event.user_id = history.user_id
      and coalesce(event.difficulty, 0) >= target_room.min_difficulty
      and event.accepted_at >= period.period_start and event.accepted_at < period.period_end
    group by period.period_start, period.period_end, period.period_number, history.user_id, history.role, profile.handle, profile.nickname, profile.avatar_url
  )
  select jsonb_build_object(
    'entries', coalesce(jsonb_agg(to_jsonb(history_rows) order by case when safe_order = 'newest' then period_number end desc, case when safe_order = 'oldest' then period_number end asc, nickname, handle), '[]'::jsonb),
    'page', safe_page, 'pageSize', safe_page_size, 'totalPeriods', total_periods,
    'totalPages', case when total_periods = 0 then 0 else ceil(total_periods::numeric / safe_page_size)::integer end
  ) into result from history_rows;
  return result;
end;
$$;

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
  if auth.uid() is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  if not public.is_study_member(target_study) then raise exception '스터디 멤버만 풀이 상세를 볼 수 있어요.'; end if;
  select room.goal_period, room.min_difficulty into target_period, target_min_difficulty from study_rooms room where room.id = target_study;
  if target_period is null then raise exception '존재하지 않는 스터디룸이에요.'; end if;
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

create or replace function public.record_programmers_event(
  auth_token_hash text,
  event_problem_id text,
  event_title text,
  event_url text,
  event_language text,
  event_started_at timestamptz,
  event_duration_seconds integer,
  event_accepted_at timestamptz
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare target_user uuid; inserted_id uuid;
begin
  select user_id into target_user from extension_connections where token_hash = auth_token_hash;
  if target_user is null then raise exception '유효하지 않은 확장 프로그램 토큰이에요.' using errcode = '28000'; end if;
  update extension_connections set last_seen_at = now() where token_hash = auth_token_hash;
  insert into solve_events(user_id, problem_id, title, url, language, problem_type, started_at, duration_seconds, accepted_at)
  values(
    target_user,
    event_problem_id,
    left(event_title, 200),
    event_url,
    event_language,
    case
      when lower(btrim(coalesce(event_language, ''))) in ('mariadb', 'microsoft sql server', 'mssql', 'mysql', 'oracle', 'postgres', 'postgresql', 'sql', 'sql server', 'sqlite') then 'sql'
      else 'algorithm'
    end,
    event_started_at,
    event_duration_seconds,
    event_accepted_at
  )
  on conflict(user_id, platform, problem_id) do nothing returning id into inserted_id;
  return jsonb_build_object('id', inserted_id, 'duplicate', inserted_id is null);
end;
$$;

create or replace function public.exchange_extension_connection_code(
  presented_code_hash text,
  presented_code_challenge text,
  presented_installation_id uuid,
  issued_token_hash text
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  connection_code extension_connection_codes%rowtype;
  connected_at timestamptz := now();
begin
  update extension_connection_codes
  set used_at = connected_at
  where code_hash = presented_code_hash
    and code_challenge = presented_code_challenge
    and installation_id = presented_installation_id
    and used_at is null
    and expires_at > connected_at
  returning * into connection_code;

  if not found then return null; end if;

  insert into extension_connections(user_id, installation_id, device_name, token_hash, created_at, last_seen_at)
  values(connection_code.user_id, connection_code.installation_id, connection_code.device_name, issued_token_hash, connected_at, null)
  on conflict(user_id, installation_id) do update
  set device_name = excluded.device_name,
      token_hash = excluded.token_hash,
      created_at = excluded.created_at,
      last_seen_at = null;

  return jsonb_build_object(
    'installationId', connection_code.installation_id,
    'deviceName', connection_code.device_name,
    'connectedAt', connected_at
  );
end;
$$;

create or replace function public.delete_own_account()
returns void language plpgsql security definer set search_path = '' as $$
declare target_user uuid := auth.uid();
begin
  if target_user is null then raise exception '로그인이 필요해요.' using errcode = '42501'; end if;
  delete from public.profiles where id = target_user;
  delete from auth.users where id = target_user;
end;
$$;

drop function if exists public.dashboard_ranking(integer);

drop function if exists public.friend_contribution_events(date);
create function public.friend_contribution_events(first_date date)
returns table(
  friend_id uuid,
  title text,
  language text,
  difficulty smallint,
  accepted_at timestamptz,
  problem_id text
)
language sql
stable
security definer
set search_path = ''
as $$
  with bounds as (
    select
      (current_timestamp at time zone 'Asia/Seoul')::date as today,
      greatest(
        coalesce(first_date, (current_timestamp at time zone 'Asia/Seoul')::date - 111),
        (current_timestamp at time zone 'Asia/Seoul')::date - 111
      ) as first_day
  )
  select
    event.user_id as friend_id,
    event.title,
    event.language,
    event.difficulty,
    event.accepted_at,
    event.problem_id
  from bounds
  join public.friendships friendship
    on friendship.user_id = (select auth.uid())
  join public.solve_events event
    on event.user_id = friendship.friend_id
  where (select auth.uid()) is not null
    and event.accepted_at >= (bounds.first_day::timestamp at time zone 'Asia/Seoul')
    and event.accepted_at < ((bounds.today + 1)::timestamp at time zone 'Asia/Seoul')
  order by event.user_id, event.accepted_at;
$$;

alter table public.profiles enable row level security;
alter table public.friend_requests enable row level security;
alter table public.friendships enable row level security;
alter table public.study_rooms enable row level security;
alter table public.study_members enable row level security;
alter table public.study_membership_history enable row level security;
alter table public.study_comments enable row level security;
alter table public.study_room_access enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.study_notifications enable row level security;
alter table public.extension_connections enable row level security;
alter table public.extension_connection_codes enable row level security;
alter table public.solve_events enable row level security;
alter table public.problem_memos enable row level security;
alter table public.problem_reviews enable row level security;

drop policy if exists profiles_read_authenticated on public.profiles;
create policy profiles_read_authenticated on public.profiles for select to authenticated using (true);
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

drop policy if exists friend_requests_read_participant on public.friend_requests;
create policy friend_requests_read_participant on public.friend_requests for select to authenticated using ((select auth.uid()) in (sender_id, receiver_id));
drop policy if exists friendships_read_self on public.friendships;
create policy friendships_read_self on public.friendships for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists study_rooms_read_members on public.study_rooms;
drop policy if exists study_rooms_read_authenticated on public.study_rooms;
create policy study_rooms_read_authenticated on public.study_rooms for select to authenticated using (true);
drop policy if exists study_rooms_create on public.study_rooms;
drop policy if exists study_rooms_update_owner on public.study_rooms;

drop policy if exists study_members_read_members on public.study_members;
drop policy if exists study_members_read_authenticated on public.study_members;
create policy study_members_read_authenticated on public.study_members for select to authenticated using (true);
drop policy if exists study_members_join_self on public.study_members;

drop policy if exists study_comments_read_members on public.study_comments;
create policy study_comments_read_members on public.study_comments for select to authenticated using (public.is_study_member(study_id));
drop policy if exists study_comments_create_members on public.study_comments;
create policy study_comments_create_members on public.study_comments for insert to authenticated with check (author_id = (select auth.uid()) and public.is_study_member(study_id));

drop policy if exists extension_connections_self on public.extension_connections;
create policy extension_connections_self on public.extension_connections for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists solve_events_read_self on public.solve_events;
create policy solve_events_read_self on public.solve_events for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists problem_memos_self on public.problem_memos;
create policy problem_memos_self on public.problem_memos for all to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists problem_reviews_self on public.problem_reviews;
create policy problem_reviews_self on public.problem_reviews for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant usage on schema public to authenticated;
revoke all on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant update(nickname, bio, avatar_url, guide_completed_at, problem_memo_prompt_enabled) on public.profiles to authenticated;
grant select on public.friend_requests, public.friendships to authenticated;
revoke all on public.study_rooms from authenticated;
grant select(id, owner_id, name, description, emoji, weekly_goal, max_members, is_private, created_at, goal_period, goal_count, min_difficulty) on public.study_rooms to authenticated;
revoke all on public.study_members from authenticated;
grant select(study_id, user_id, role, joined_at, sort_order) on public.study_members to authenticated;
revoke all on public.study_membership_history from anon, authenticated;
grant select, insert on public.study_comments to authenticated;
revoke all on public.push_subscriptions from public, anon, authenticated;
revoke all on public.study_notifications from public, anon, authenticated;
grant all on public.push_subscriptions, public.study_notifications to service_role;
revoke all on public.extension_connections from authenticated;
grant select, delete on public.extension_connections to authenticated;
revoke all on public.extension_connection_codes from public, anon, authenticated;
grant all on public.extension_connection_codes to service_role;
grant select on public.solve_events to authenticated;
revoke all on public.problem_memos from authenticated;
grant select, insert, update, delete on public.problem_memos to authenticated;
revoke all on public.problem_reviews from public, anon, authenticated;
grant select, insert, delete on public.problem_reviews to authenticated;
grant all on public.problem_reviews to service_role;
revoke execute on function public.claim_handle(text), public.is_handle_available(text), public.send_friend_request(text), public.respond_friend_request(uuid, boolean), public.remove_friend(uuid), public.is_study_member(uuid), public.create_study_room(text, text, integer, text, text, integer) from public, anon;
grant execute on function public.claim_handle(text), public.is_handle_available(text), public.send_friend_request(text), public.respond_friend_request(uuid, boolean), public.remove_friend(uuid), public.is_study_member(uuid), public.create_study_room(text, text, integer, text, text, integer) to authenticated;
revoke execute on function public.cancel_friend_request(uuid) from public, anon;
grant execute on function public.cancel_friend_request(uuid) to authenticated;
grant usage on schema public to anon;
revoke execute on function public.record_programmers_event(text, text, text, text, text, timestamptz, integer, timestamptz) from public, anon, authenticated;
revoke execute on function public.exchange_extension_connection_code(text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.exchange_extension_connection_code(text, text, uuid, text) to service_role;
revoke execute on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;
revoke execute on function public.friend_contribution_events(date) from public, anon;
grant execute on function public.friend_contribution_events(date) to authenticated;
revoke execute on function public.has_study_room_access(uuid), public.verify_study_room_password(uuid, text), public.join_study_room(uuid) from public, anon;
grant execute on function public.has_study_room_access(uuid), public.verify_study_room_password(uuid, text), public.join_study_room(uuid) to authenticated;
revoke execute on function public.delete_study_room(uuid), public.leave_study_room(uuid) from public, anon;
grant execute on function public.delete_study_room(uuid), public.leave_study_room(uuid) to authenticated;
revoke execute on function public.update_study_room(uuid, text, text, boolean, text) from public, anon;
grant execute on function public.update_study_room(uuid, text, text, boolean, text) to authenticated;
revoke execute on function public.study_member_goal_progress(uuid) from public, anon;
grant execute on function public.study_member_goal_progress(uuid) to authenticated;
revoke execute on function public.study_goal_history(uuid) from public, anon;
grant execute on function public.study_goal_history(uuid) to authenticated;
revoke execute on function public.study_member_solve_events(uuid) from public, anon;
grant execute on function public.study_member_solve_events(uuid) to authenticated;
revoke execute on function public.study_room_directory(text, text, integer, integer, integer[], boolean) from public, anon;
grant execute on function public.study_room_directory(text, text, integer, integer, integer[], boolean) to authenticated;
revoke execute on function public.reorder_joined_studies(uuid[]) from public, anon;
grant execute on function public.reorder_joined_studies(uuid[]) to authenticated;
revoke execute on function public.study_room_detail(uuid) from public, anon;
grant execute on function public.study_room_detail(uuid) to authenticated;
revoke execute on function public.study_goal_history_page(uuid, integer, integer, text) from public, anon;
grant execute on function public.study_goal_history_page(uuid, integer, integer, text) to authenticated;
revoke execute on function public.study_member_period_solve_events(uuid, uuid, timestamptz) from public, anon;
grant execute on function public.study_member_period_solve_events(uuid, uuid, timestamptz) to authenticated;
revoke execute on function public.set_study_notifications(uuid, boolean) from public, anon;
grant execute on function public.set_study_notifications(uuid, boolean) to authenticated;
revoke execute on function public.study_room_notification_settings(uuid) from public, anon;
grant execute on function public.study_room_notification_settings(uuid) to authenticated;
revoke execute on function public.create_study_poke(uuid, uuid) from public, anon;
grant execute on function public.create_study_poke(uuid, uuid) to authenticated;
revoke execute on function public.claim_study_goal_reminders() from public, anon, authenticated;
grant execute on function public.claim_study_goal_reminders() to service_role;
revoke execute on function public.my_study_notifications(integer) from public, anon;
grant execute on function public.my_study_notifications(integer) to authenticated;
revoke execute on function public.unread_study_notification_count() from public, anon;
grant execute on function public.unread_study_notification_count() to authenticated;
revoke execute on function public.mark_study_notifications_read(uuid) from public, anon;
grant execute on function public.mark_study_notifications_read(uuid) to authenticated;
revoke execute on function public.study_daily_champions(uuid) from public, anon;
grant execute on function public.study_daily_champions(uuid) to authenticated;
revoke execute on function public.claim_study_notifications(text) from public, anon, authenticated;
grant execute on function public.claim_study_notifications(text) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 512000, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists avatars_read_own on storage.objects;
create policy avatars_read_own on storage.objects for select to authenticated
using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists avatars_insert_own on storage.objects;
create policy avatars_insert_own on storage.objects for insert to authenticated
with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists avatars_update_own on storage.objects;
create policy avatars_update_own on storage.objects for update to authenticated
using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists avatars_delete_own on storage.objects;
create policy avatars_delete_own on storage.objects for delete to authenticated
using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 대시보드 목록은 필요한 10개만 반환하고, 전체 통계는 행 개수 제한 없이 집계한다.
create index if not exists solve_events_user_accepted_id
  on public.solve_events(user_id, accepted_at desc, id desc);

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

create or replace function public.dashboard_solve_summary()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with viewer_events as materialized (
    select (event.accepted_at at time zone 'Asia/Seoul')::date as solved_day
    from public.solve_events event
    where event.user_id = (select auth.uid())
  ), solved_days as (
    select distinct solved_day from viewer_events
    where solved_day <= (now() at time zone 'Asia/Seoul')::date
  ), ordered_days as (
    select solved_day, row_number() over (order by solved_day desc) as day_position,
      max(solved_day) over () as latest_day
    from solved_days
  )
  select jsonb_build_object(
    'totalSolved', (select count(*) from viewer_events),
    'currentStreak', (
      select count(*) from ordered_days
      where latest_day >= (now() at time zone 'Asia/Seoul')::date - 1
        and solved_day = latest_day - (day_position - 1)::integer
    )
  );
$$;

-- 공통 난이도 척도: solved.ac 레벨(1 브론즈5 ~ 30 루비1). 프로그래머스 Lv은 대응 티어로 환산한다.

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

-- 유형별 점수와 동점 풀이 수로 정렬하며 기본 유형은 알고리즘이다.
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

revoke execute on function public.dashboard_solves_page(integer) from public, anon;
revoke execute on function public.dashboard_solve_summary() from public, anon;
revoke execute on function public.dashboard_ranking_page(integer, text) from public, anon;
grant execute on function public.dashboard_solves_page(integer) to authenticated;
grant execute on function public.dashboard_solve_summary() to authenticated;
grant execute on function public.dashboard_ranking_page(integer, text) to authenticated;

-- 아래 두 묶음은 supabase/chat.sql, supabase/study-lounge-read.sql과 같다(운영 DB 정의와 대조함). 새 설치도 채팅과 라운지 안 읽음 표시를 갖게 한다.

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
  for insert to authenticated with check (sender_id = auth.uid() and public.is_chat_member(room_id));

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

commit;
