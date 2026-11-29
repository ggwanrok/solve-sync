import assert from "node:assert/strict"
import test from "node:test"
import { chatRoomTitle, mergeChatMessages, normalizeChatRoomName, unreadReaderCount, validateChatMessage } from "../lib/chat.ts"

const m = (id, nickname, joined, read) => ({ id, handle: id, nickname, avatar_url: null, joined_at: joined, last_read_at: read })
const T = (min) => `2026-11-29T10:${String(min).padStart(2, "0")}:00.000Z`

test("방 제목: 이름이 있으면 이름", () => assert.equal(chatRoomTitle({ name: "알고방", members: [] }, "me"), "알고방"))
test("방 제목: 이름이 없으면 나를 뺀 닉네임", () =>
  assert.equal(chatRoomTitle({ name: null, members: [m("me", "나", T(0), T(0)), m("a", "지훈", T(0), T(0)), m("b", null, T(0), T(0))] }, "me"), "지훈, b"))
test("방 제목: 3명 초과면 외 n명", () =>
  assert.equal(chatRoomTitle({ name: null, members: ["me", "a", "b", "c", "d"].map((id) => m(id, id.toUpperCase(), T(0), T(0))) }, "me"), "A, B, C 외 1명"))
test("방 제목: 나만 남으면 '대화 상대 없음'", () =>
  assert.equal(chatRoomTitle({ name: null, members: [m("me", "나", T(0), T(0))] }, "me"), "대화 상대 없음"))

test("안 읽은 수: 보낸 사람·이후 입장자·이미 읽은 사람 제외", () => {
  const members = [m("s", "S", T(0), T(0)), m("a", "A", T(0), T(4)), m("b", "B", T(0), T(6)), m("late", "L", T(7), T(7))]
  assert.equal(unreadReaderCount({ sender_id: "s", created_at: T(5) }, members), 1)
})
test("안 읽은 수: 시스템 메시지(sender null)는 0", () =>
  assert.equal(unreadReaderCount({ sender_id: null, created_at: T(5) }, [m("a", "A", T(0), T(0))]), 0))

test("메시지 검증: trim 후 1~1000자", () => {
  assert.deepEqual(validateChatMessage("  안녕 "), { ok: true, body: "안녕" })
  assert.equal(validateChatMessage("   ").ok, false)
  assert.equal(validateChatMessage("가".repeat(1001)).ok, false)
  assert.equal(validateChatMessage("가".repeat(1000)).ok, true)
})
test("방 이름 정규화: 빈 값은 null, 40자 초과는 throw", () => {
  assert.equal(normalizeChatRoomName("  "), null)
  assert.equal(normalizeChatRoomName(" 알고 "), "알고")
  assert.throws(() => normalizeChatRoomName("가".repeat(41)))
})
test("메시지 병합: id 중복 제거 + 시간순", () => {
  const a = { id: "1", room_id: "r", sender_id: "s", body: "x", created_at: T(2) }
  const b = { id: "2", room_id: "r", sender_id: "s", body: "y", created_at: T(1) }
  assert.deepEqual(mergeChatMessages([a], [a, b]).map((x) => x.id), ["2", "1"])
})
