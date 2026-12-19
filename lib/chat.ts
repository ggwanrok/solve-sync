export const CHAT_MESSAGE_MAX = 1000
export const CHAT_ROOM_NAME_MAX = 40
export const CHAT_GROUP_MAX_MEMBERS = 20

export type ChatMember = { id: string; handle: string; nickname: string | null; avatar_url: string | null; joined_at: string; last_read_at: string }
export type ChatMessage = { id: string; room_id: string; sender_id: string | null; body: string; created_at: string }
export type ChatRoom = {
  id: string
  name: string | null
  is_group: boolean
  last_message_at: string | null
  members: ChatMember[]
  last_message: ChatMessage | null
  unread_count: number
  // 메시지를 보낼 수 있는지. 친구가 아니게 된 1:1 대화는 false(flow-fixes.sql). 예전 DB 응답에는 없다.
  can_send?: boolean
}

export const chatMemberName = (member: Pick<ChatMember, "nickname" | "handle">) => member.nickname || member.handle

export function chatRoomTitle(room: Pick<ChatRoom, "name" | "members">, viewerId: string): string {
  if (room.name) return room.name
  const names = room.members.filter((member) => member.id !== viewerId).map(chatMemberName)
  if (names.length === 0) return "대화 상대 없음"
  if (names.length <= 3) return names.join(", ")
  return `${names.slice(0, 3).join(", ")} 외 ${names.length - 3}명`
}

export function unreadReaderCount(
  message: Pick<ChatMessage, "sender_id" | "created_at">,
  members: Pick<ChatMember, "id" | "joined_at" | "last_read_at">[],
): number {
  if (!message.sender_id) return 0
  const sentAt = Date.parse(message.created_at)
  return members.filter((member) =>
    member.id !== message.sender_id
    && Date.parse(member.joined_at) <= sentAt
    && Date.parse(member.last_read_at) < sentAt,
  ).length
}

export function validateChatMessage(body: string): { ok: true; body: string } | { ok: false; message: string } {
  const trimmed = body.trim()
  if (!trimmed) return { ok: false, message: "메시지를 입력해 주세요." }
  if (trimmed.length > CHAT_MESSAGE_MAX) return { ok: false, message: "메시지는 1000자까지 보낼 수 있어요." }
  return { ok: true, body: trimmed }
}

export function normalizeChatRoomName(name: string | null | undefined): string | null {
  const trimmed = name?.trim() || ""
  if (!trimmed) return null
  if (trimmed.length > CHAT_ROOM_NAME_MAX) throw new Error("채팅방 이름은 40자까지 입력할 수 있어요.")
  return trimmed
}

export function mergeChatMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map(current.map((message) => [message.id, message]))
  incoming.forEach((message) => byId.set(message.id, message))
  return [...byId.values()].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
}
