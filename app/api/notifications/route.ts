import { NextResponse } from "next/server"
import { createRequestClient } from "@/utils/supabase/request"
import { loadPendingFriendRequestCount, loadStudyNotificationInbox } from "@/lib/server/viewer"

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

// 벨을 열거나 알림을 읽은 뒤 알림함과 받은 친구 요청 수만 새로 받는다(페이지 전체를 다시 그리지 않게).
export async function GET(request: Request) {
  const { supabase, accessToken } = await createRequestClient(request)
  const { data: { user } } = await supabase.auth.getUser(accessToken)
  if (!user) return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 })
  const [inbox, pendingFriendRequestCount] = await Promise.all([
    loadStudyNotificationInbox(supabase),
    loadPendingFriendRequestCount(supabase, user.id),
  ])
  return NextResponse.json({ inbox, pendingFriendRequestCount }, { headers: { "cache-control": "no-store" } })
}

export async function PATCH(request: Request) {
  const { supabase, accessToken } = await createRequestClient(request)
  const { data: { user } } = await supabase.auth.getUser(accessToken)
  if (!user) return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 })

  let input: { id?: unknown }
  try {
    input = await request.json()
  } catch {
    return NextResponse.json({ error: "올바른 알림 정보가 필요해요." }, { status: 400 })
  }
  if (input.id !== undefined && (typeof input.id !== "string" || !UUID_PATTERN.test(input.id))) {
    return NextResponse.json({ error: "유효한 알림이 아니에요." }, { status: 400 })
  }

  const { data, error } = await supabase.rpc("mark_study_notifications_read", {
    target_notification: input.id || null,
  })
  if (error) {
    console.error("mark study notifications read failed", { message: error.message })
    return NextResponse.json({ error: "알림을 읽음 처리하지 못했어요." }, { status: 400 })
  }
  return NextResponse.json({ updated: Number(data) || 0 })
}
