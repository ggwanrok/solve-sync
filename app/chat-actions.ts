"use server"

import { after } from "next/server"
import { chatMemberName, chatRoomTitle, validateChatMessage, type ChatMember, type ChatMessage } from "@/lib/chat"
import { deliverPushToUser } from "@/lib/server/push-delivery"
import { getViewer } from "@/lib/server/viewer"
import { isWebPushConfigured } from "@/lib/server/web-push"
import { createAdminClient } from "@/utils/supabase/admin"

// retry: false면 다시 보내도 안 된다(권한 없음). 화면은 "다시 보내기" 대신 입력칸을 막는다.
type SendResult = { ok: true; message: ChatMessage } | { ok: false; message: string; retry?: boolean }

export async function sendChatMessage(roomId: string, body: string): Promise<SendResult> {
  const { supabase, user } = await getViewer()
  if (!user) return { ok: false, message: "로그인이 필요해요." }
  const validated = validateChatMessage(body)
  if (!validated.ok) return validated

  const { data, error } = await supabase
    .from("chat_messages")
    .insert({ room_id: roomId, sender_id: user.id, body: validated.body })
    .select("id,room_id,sender_id,body,created_at")
    .single()
  if (error || !data) {
    console.error("chat message insert failed", { roomId, message: error?.message })
    // 권한 오류(42501)는 다시 보내도 안 된다. 1:1 대화는 친구 사이에서만 보낼 수 있다(chat.sql can_send_chat_message).
    if (error?.code === "42501") return { ok: false, message: "이 대화에는 메시지를 보낼 수 없어요.", retry: false }
    return { ok: false, message: "메시지를 보내지 못했어요." }
  }

  const message = data as ChatMessage
  after(() => pushChatMessage(message, user.id))
  return { ok: true, message }
}

async function pushChatMessage(message: ChatMessage, senderId: string) {
  if (!isWebPushConfigured()) return
  const admin = createAdminClient()
  if (!admin) return
  try {
    const [{ data: room }, { data: memberRows }] = await Promise.all([
      admin.from("chat_rooms").select("name,is_group").eq("id", message.room_id).single(),
      admin.from("chat_members").select("user_id,profile:profiles(id,handle,nickname,avatar_url)").eq("room_id", message.room_id).is("left_at", null),
    ])
    if (!room || !memberRows) return
    const members = memberRows
      .map((row) => row.profile as unknown as Omit<ChatMember, "joined_at" | "last_read_at"> | null)
      .filter((profile): profile is Omit<ChatMember, "joined_at" | "last_read_at"> => Boolean(profile))
      .map((profile) => ({ ...profile, joined_at: "", last_read_at: "" }))
    const sender = members.find((member) => member.id === senderId)
    const senderName = sender ? chatMemberName(sender) : "친구"
    const preview = message.body.replace(/\s+/g, " ").slice(0, 100)

    await Promise.all(members.filter((member) => member.id !== senderId).map(async (member) => {
      try {
        await deliverPushToUser(admin, member.id, {
          title: room.is_group ? chatRoomTitle({ name: room.name, members }, member.id) : senderName,
          body: room.is_group ? `${senderName}: ${preview}` : preview,
          url: `/?chat=${message.room_id}`,
          tag: `chat-${message.room_id}`,
          urgency: "high",
        })
      } catch (error) {
        console.error("chat push delivery failed", { roomId: message.room_id, error: error instanceof Error ? error.message : "unknown" })
      }
    }))
  } catch (error) {
    console.error("chat push delivery failed", { roomId: message.room_id, error: error instanceof Error ? error.message : "unknown" })
  }
}
