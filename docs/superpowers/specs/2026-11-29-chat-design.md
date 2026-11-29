# 채팅(DM·그룹) 설계

## 목적

친구끼리 솔브싱크 안에서 바로 대화할 수 있게 한다. 어느 페이지에 있든 오른쪽 아래 고정 패널에서 채팅을 열고, 1:1뿐 아니라 여러 친구를 묶은 그룹방도 만들 수 있다.

## 범위

### 포함

- 채팅방 종류: 1:1(direct), 그룹(group)
- 방 만들기: "새 채팅" → 친구 1명 이상 선택 → 이름(선택) → 생성
  - 친구 1명만 고르고 이름이 없으면 1:1 방이 된다. 같은 상대와의 1:1 방이 이미 있으면 그 방을 연다(새로 만들지 않음).
  - 친구 2명 이상을 고르거나 이름을 지정하면 그룹 방이 된다.
- 그룹 멤버 규칙
  - 방 멤버 누구나 **자기 친구**를 초대할 수 있다(기존 멤버끼리 친구일 필요 없음).
  - 누구나 나갈 수 있다. 강퇴와 방장 개념은 없다.
  - 최대 20명
  - 방 이름은 멤버 누구나 바꿀 수 있다. 1~40자이며, 비우면 멤버 닉네임을 이어 붙인 이름으로 표시한다.
- 1:1 방의 "나가기"는 목록에서 숨기는 효과를 낸다. 같은 상대와 다시 채팅을 시작하면 같은 방에 다시 들어간다.
- 메시지: 텍스트 1~1000자. 수정과 삭제는 없다.
- 시스템 메시지: 그룹에서 초대·나가기·이름 변경이 일어나면 한 줄을 남긴다(sender 없음).
- 읽음 표시: 메시지마다 "아직 안 읽은 멤버 수"를 숫자로 보여준다. 0이면 숨긴다.
  - 집계 대상은 메시지 시점에 방에 있던 멤버 중 보낸 사람을 뺀 인원이다.
- 안 읽음 배지: 패널 머리에는 전체 합계, 방 목록과 최소화된 탭에는 방별 수를 표시한다.
- 웹푸시: 메시지를 보내면 보낸 사람을 뺀 멤버 전원에게 보낸다. 알림 클릭 시 해당 방을 연다.
- 실시간: 새 메시지와 읽음 변화가 새로고침 없이 반영된다.
- 친구를 삭제해도 기존 방과 대화는 유지된다. 새 방 생성과 초대만 친구 관계를 요구한다.

### 제외

- 온라인/접속 상태 표시
- 메시지 수정·삭제, 이미지·파일, 이모지 반응
- 방별 알림 끄기(푸시 음소거)
- 인앱 알림함(notification-center)에 채팅 항목 추가
- 차단·신고(친구끼리만 가능하므로 친구 삭제로 대체)

## 화면

- **고정 패널**(`components/chat-dock.tsx`): `AppShell` 안에서 오른쪽 아래에 고정된다.
  - 머리: "채팅" + 전체 안 읽음 배지 + 접기 토글. 접으면 머리 막대만 남는다.
  - 본문: 대화 이력이 있는 방 목록(최근 메시지 순). 각 행에는 방 이름, 마지막 메시지 미리보기, 안 읽음 수를 표시한다.
  - "새 채팅" 버튼 → 다이얼로그: 친구 다중 선택(검색) + 방 이름(선택)
- **대화창**: 방을 누르면 패널 왼쪽에 붙어 열린다.
  - 데스크톱에서는 최대 2개까지 열리고, 3번째를 열면 가장 오래된 창이 닫힌다.
  - 머리를 누르면 최소화(탭)된다. X로 닫는다.
  - 메시지 목록: 내 메시지는 오른쪽(primary 색), 상대 메시지는 왼쪽에 이름과 함께 표시한다. 안 읽은 수 숫자와 시각도 보여준다.
  - 입력창: Enter로 전송하고 IME 조합 중에는 무시한다. 1000자 제한이다.
  - 방 메뉴: 이름 변경, 친구 초대, 나가기
  - 창을 열고 있으면 새 메시지를 받는 즉시 읽음 처리한다.
- **모바일**(`lg` 미만): 패널은 하단 버튼으로 접혀 있고, 방을 열면 전체 화면 시트가 된다(한 번에 1개).
- 대화창을 연 상태는 새로고침하면 초기화된다(저장하지 않음). 알림 URL `?chat=<roomId>`로 들어오면 해당 방을 연다.

## 데이터 (`supabase/chat.sql`)

```
chat_rooms
  id uuid pk
  name text null            check 1~40자
  is_group boolean not null
  direct_key text unique null   -- 1:1 방: least(a,b)||':'||greatest(a,b)
  created_by uuid -> profiles
  created_at, last_message_at timestamptz

chat_members
  room_id -> chat_rooms on delete cascade
  user_id -> profiles on delete cascade
  joined_at timestamptz default now()
  last_read_at timestamptz default now()
  left_at timestamptz null   -- 나간 시각(소프트 삭제)
  pk (room_id, user_id)
  index (user_id)

chat_messages
  id uuid pk
  room_id -> chat_rooms on delete cascade
  sender_id uuid null -> profiles on delete set null   -- null = 시스템 메시지
  body text not null check 1~1000자
  created_at timestamptz default now()
  index (room_id, created_at desc)
```

- 트리거: `chat_messages`에 insert되면 `chat_rooms.last_message_at`을 갱신한다.
- 나가기는 `chat_members.left_at`을 채우는 소프트 삭제다(Realtime DELETE 이벤트는 RLS 없이 전체 구독자에게 전달되므로 행을 지우지 않는다). 1:1 방은 새 메시지가 오면 트리거가 `left_at`을 비워 다시 보이게 한다.
- `chat_messages`의 `id`·`created_at`은 BEFORE INSERT 트리거로 서버 값으로 고정한다.

### RLS

- 헬퍼 `is_chat_member(room_id)`: `security definer`. RLS 재귀를 피하기 위해 둔다.
- `chat_rooms` select: 멤버만. 직접 insert/update/delete는 금지하고 RPC로만 처리한다.
- `chat_members` select: 같은 방 멤버만. 직접 쓰기는 금지한다(`last_read_at`도 RPC로 갱신).
- `chat_messages` select: 멤버만. insert: `sender_id = auth.uid()` 이고 멤버일 때만 허용한다. update/delete는 금지한다.

### RPC (`security definer`, `authenticated`만 실행)

| 함수 | 동작 |
|---|---|
| `create_chat_room(member_ids uuid[], room_name text)` | 모든 대상이 호출자의 친구인지 검증, 인원 상한 검증. 1:1이면 `direct_key`로 기존 방을 찾고 빠진 멤버를 다시 넣는다. room id를 반환한다 |
| `invite_chat_members(room_id, member_ids uuid[])` | 호출자가 멤버이고 방이 그룹인지, 대상이 호출자의 친구인지 검증하고 20명 상한을 확인한다. 시스템 메시지를 남긴다 |
| `leave_chat_room(room_id)` | 멤버에서 제거한다. 그룹이면 시스템 메시지를 남긴다. 남은 멤버가 0명이면 방을 삭제한다 |
| `rename_chat_room(room_id, room_name)` | 그룹만 가능하다. 빈 값이면 null로 저장한다. 시스템 메시지를 남긴다 |
| `mark_chat_read(room_id)` | 내 `last_read_at = now()` |
| `get_chat_rooms()` | 내 방 목록: 방 정보, 멤버 프로필(id, handle, nickname, avatar_url, last_read_at, joined_at), 마지막 메시지, 내 안 읽음 수. 메시지가 없는 그룹 방도 포함한다(이력이 없는 1:1은 생성 직후에만 클라이언트가 연다) |

### Realtime

- `supabase_realtime` publication에 `chat_messages`와 `chat_members`를 추가한다. `study-comments-realtime.sql`처럼 여러 번 실행해도 안전하게 만든다.
- `postgres_changes`는 RLS를 따르므로 클라이언트는 필터 없이 구독해도 자기 방 이벤트만 받는다.

## 서버

- `app/chat-actions.ts`
  - `sendChatMessage(roomId, body)`: 서버 Supabase 클라이언트(RLS 적용)로 insert한다. 그다음 `after()`에서 admin 클라이언트로 다른 멤버를 조회하고 `deliverPushToUser`를 호출한다. 푸시 제목은 방 이름(1:1이면 보낸 사람 이름), 본문은 메시지 앞부분, url은 `/?chat=<roomId>`이다. 저장된 메시지를 반환한다.
  - 나머지 동작(생성·초대·나가기·이름 변경·읽음·목록)은 클라이언트에서 RPC를 바로 호출한다.
- 푸시 전송 실패는 로그만 남기고 메시지 전송은 성공으로 처리한다.

## 클라이언트 상태와 흐름

1. 패널이 마운트되면 `get_chat_rooms()`를 호출한다. 메시지는 대화창을 열 때 최근 50개를 가져오고, 위로 스크롤하면 이전 메시지를 더 가져온다.
2. 실시간 채널 하나로 다음을 처리한다.
   - `chat_messages` INSERT → 해당 방의 미리보기와 안 읽음 수를 갱신한다. 열린 창이면 메시지를 붙이고 `mark_chat_read`를 호출한다. 모르는 방이면 `get_chat_rooms()`를 다시 불러온다.
   - `chat_members` UPDATE/INSERT → `last_read_at`을 갱신해 안 읽은 수를 다시 계산한다. `left_at`이 채워지면 나간 것으로 처리한다. 시스템 메시지가 오면 목록을 다시 불러온다.
3. 채널이 끊겼다가 다시 연결되면 목록과 열린 방을 다시 불러온다(라운지 구현과 같은 방식).
4. 내가 보낸 메시지는 낙관적으로 먼저 추가하고, 서버가 응답하면 확정한다. 실시간으로 같은 id가 오면 무시한다.

## 순수 로직 (`lib/chat.ts`, `node --test`)

- `unreadReaderCount(message, members)`: 아직 안 읽은 멤버 수. `joined_at <= created_at`이고 보낸 사람이 아니며 `last_read_at < created_at`인 멤버를 센다.
- `chatRoomTitle(room, viewerId)`: 이름이 있으면 그 이름, 없으면 나를 뺀 멤버 닉네임을 쉼표로 잇는다. 3명을 넘으면 "외 n명"을 붙인다.
- `validateChatMessage(body)`: trim 후 1~1000자인지 검사한다.

## 오류 처리

- RPC 검증 실패(친구 아님, 인원 초과, 멤버 아님)는 한국어 메시지로 `raise exception`하고, 클라이언트는 toast로 보여준다.
- 전송에 실패하면 낙관적으로 추가한 메시지에 "다시 보내기"를 표시한다.

## 완료 기준

- 위 범위의 1:1과 그룹 채팅이 두 계정에서 실시간으로 동작한다(전송, 읽음 숫자, 배지, 초대, 나가기, 이름 변경).
- 푸시 구독자가 다른 사용자의 메시지 푸시를 받는다.
- `npm run lint`와 `npm test`가 통과한다.
- `supabase/chat.sql`은 운영 DB에 수동으로 적용해야 한다(배포 전에 사용자가 실행).
