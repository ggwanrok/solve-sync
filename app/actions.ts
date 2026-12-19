"use server"

import { revalidatePath } from "next/cache"
import { after } from "next/server"
import { redirect } from "next/navigation"
import { getViewer } from "@/lib/server/viewer"
import { deliverPushToUser } from "@/lib/server/push-delivery"
import { isWebPushConfigured } from "@/lib/server/web-push"
import { findStudyMentionMatches, normalizeStudyMentionNickname, type StudyMentionCandidate } from "@/lib/study-mentions"
import { createAdminClient } from "@/utils/supabase/admin"
import { normalizeProblemMemoInput, type ProblemMemoInput } from "@/lib/problem-memo"
import { koreanMessage } from "@/lib/korean-message"

// 서버 액션에서 던진 오류는 운영 빌드에서 메시지가 지워져 화면에 영어 일반 문구가 뜬다.
// 그래서 실패는 던지지 않고 { ok: false, message }로 돌려준다. SQL이 올린 한글 메시지는 그대로, 그 밖에는 화면 문구를 쓴다.
function failure(error: { message: string }, fallback: string) {
  return { ok: false as const, message: koreanMessage(error.message, fallback) }
}

async function userClient() {
  const { supabase, user } = await getViewer()
  if (!user) redirect("/login")
  return { supabase, user }
}

function revalidateStudyFrom(formData: FormData) {
  const studyId = String(formData.get("studyId") || "")
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(studyId)) {
    revalidatePath(`/study/${studyId}`)
  }
}

export async function sendFriendRequest(formData: FormData) {
  const { supabase } = await userClient()
  const raw = String(formData.get("handle") || "").trim().toLowerCase()
  if (!raw) return { status: "invalid" as const, message: "아이디를 입력해 주세요." }

  const { data, error } = await supabase.rpc("send_friend_request", { target_handle: raw.replace(/^@+/, "") })
  if (error) return { status: "error" as const, message: koreanMessage(error.message, "친구 요청을 보내지 못했어요. 잠시 후 다시 시도해 주세요.") }

  const status = data && typeof data === "object" && "status" in data ? data.status : null
  // 상대가 이미 나에게 요청했다면 서로 원하는 것이니 그 요청을 바로 수락한다(받은 요청을 찾아가 다시 누르지 않게).
  if (status === "incoming_pending" && data && typeof data === "object" && "request_id" in data) {
    const { error: acceptError } = await supabase.rpc("respond_friend_request", { request_id: String(data.request_id), accept: true })
    revalidatePath("/friends")
    revalidatePath("/", "layout")
    revalidateStudyFrom(formData)
    if (!acceptError) return { status: "accepted" as const, message: "상대도 친구 요청을 보내서 바로 친구가 되었어요." }
    console.error("mutual friend request accept failed", { message: acceptError.message })
    return { status: "error" as const, message: "친구 요청을 바로 수락하지 못했어요. 받은 요청을 확인해 주세요." }
  }

  switch (status) {
    case "sent":
      revalidatePath("/friends")
      revalidateStudyFrom(formData)
      return { status, message: "친구 요청을 보냈어요." }
    case "already_sent":
      return { status, message: "이미 친구 요청을 보낸 사용자예요." }
    case "incoming_pending":
      return { status, message: "이 사용자에게 받은 친구 요청이 있어요. 받은 요청에서 수락해 주세요." }
    case "already_friends":
      return { status, message: "이미 친구인 사용자예요." }
    case "self":
      return { status, message: "자기 자신에게는 친구 요청을 보낼 수 없어요." }
    case "not_found":
      return { status, message: "해당 아이디의 사용자를 찾을 수 없어요." }
    default:
      return { status: "error" as const, message: "친구 요청 상태를 확인하지 못했어요." }
  }
}

export async function respondFriendRequest(formData: FormData) {
  const { supabase } = await userClient()
  const { error } = await supabase.rpc("respond_friend_request", {
    request_id: String(formData.get("requestId")),
    accept: formData.get("decision") === "accept",
  })
  if (error) return failure(error, "친구 요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.")
  revalidatePath("/friends")
  revalidatePath("/", "layout")
  revalidateStudyFrom(formData)
  return { ok: true as const }
}

export async function cancelFriendRequest(requestId: string) {
  const { supabase } = await userClient()
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
    return { ok: false as const, message: "취소할 친구 요청 정보가 올바르지 않아요." }
  }

  const { data, error } = await supabase.rpc("cancel_friend_request", { request_id: requestId })
  if (error) {
    console.error("friend request cancellation failed", { requestId, code: error.code, message: error.message })
    return { ok: false as const, message: "친구 요청을 취소하지 못했어요. 잠시 후 다시 시도해 주세요." }
  }
  if (!data) return { ok: false as const, message: "이미 처리되었거나 취소할 수 없는 친구 요청이에요." }

  revalidatePath("/friends")
  revalidatePath("/study", "layout")
  return { ok: true as const }
}

export async function removeFriend(friendId: string) {
  const { supabase, user } = await userClient()
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(friendId)) {
    return { ok: false as const, message: "삭제할 친구 정보가 올바르지 않아요." }
  }

  const admin = createAdminClient()
  if (admin) {
    const pairFilter = `and(user_id.eq.${user.id},friend_id.eq.${friendId}),and(user_id.eq.${friendId},friend_id.eq.${user.id})`
    const { count, error } = await admin
      .from("friendships")
      .delete({ count: "exact" })
      .or(pairFilter)
    if (error) {
      console.error("friend removal failed", { userId: user.id, friendId, code: error.code, message: error.message })
      return { ok: false as const, message: "친구를 삭제하지 못했어요. 잠시 후 다시 시도해 주세요." }
    }
    if (!count) return { ok: false as const, message: "이미 친구 목록에서 삭제된 사용자예요." }
  } else {
    const { data, error } = await supabase.rpc("remove_friend", { target_user: friendId })
    if (error) {
      console.error("remove_friend RPC failed", { userId: user.id, friendId, code: error.code, message: error.message })
      return { ok: false as const, message: "친구 삭제를 위한 서버 설정이 필요해요." }
    }
    if (!data) return { ok: false as const, message: "이미 친구 목록에서 삭제된 사용자예요." }
  }

  revalidatePath("/friends")
  revalidatePath("/study", "layout")
  return { ok: true as const }
}

export async function createStudyRoom(input: { name: string; description: string; goalPeriod: "daily" | "weekly"; goalCount: number; minDifficulty: number; password: string | null }) {
  const { supabase } = await userClient()
  const { data, error } = await supabase.rpc("create_study_room", {
    room_name: input.name,
    room_description: input.description,
    room_goal_period: input.goalPeriod,
    room_goal_count: input.goalCount,
    room_min_difficulty: input.minDifficulty,
    room_password: input.password,
  })
  if (error) return failure(error, "스터디룸을 만들지 못했어요. 잠시 후 다시 시도해 주세요.")
  revalidatePath("/study")
  // 만든 방으로 바로 들어가 링크를 공유할 수 있게 방 id를 돌려준다.
  return { ok: true as const, id: typeof data === "string" ? data : null }
}

export async function addStudyComment(studyId: string, message: string, mentionedUserIds: string[] = []) {
  const { supabase, user } = await userClient()
  const normalizedMessage = message.trim()
  const { data, error } = await supabase
    .from("study_comments")
    .insert({ study_id: studyId, author_id: user.id, message: normalizedMessage })
    .select("id,study_id,author_id,message,created_at")
    .single()
  if (error) return failure(error, "메시지를 보내지 못했어요. 잠시 후 다시 시도해 주세요.")

  // 멘션 알림과 웹 푸시는 응답을 보낸 뒤에 처리한다(라운지 메시지 전송이 푸시 발송을 기다리지 않게).
  after(() => notifyStudyCommentMentions({
    studyId,
    authorId: user.id,
    commentId: data.id,
    message: normalizedMessage,
    mentionedUserIds,
  }))

  return { ok: true as const, comment: data }
}

type StudyCommentMentionInput = {
  studyId: string
  authorId: string
  commentId: string
  message: string
  mentionedUserIds: string[]
}

async function notifyStudyCommentMentions({ studyId, authorId, commentId, message, mentionedUserIds: requestedMentionUserIds }: StudyCommentMentionInput) {
  if (!message.includes("@")) return

  const admin = createAdminClient()
  if (!admin) {
    console.error("study comment mention notifications skipped: admin client is unavailable")
    return
  }

  const [{ data: members, error: membersError }, { data: room, error: roomError }] = await Promise.all([
    admin.from("study_members").select("user_id,notifications_enabled").eq("study_id", studyId),
    admin.from("study_rooms").select("name").eq("id", studyId).maybeSingle(),
  ])
  if (membersError || roomError) {
    console.error("study comment mention recipients lookup failed", {
      studyId,
      authorId,
      membersError: membersError?.message,
      roomError: roomError?.message,
    })
    return
  }

  const memberIds = (members || []).map((member) => member.user_id)
  if (memberIds.length === 0) return
  const { data: profiles, error: profilesError } = await admin
    .from("profiles")
    .select("id,nickname")
    .in("id", memberIds)
  if (profilesError) {
    console.error("study comment mention profile lookup failed", { studyId, authorId, message: profilesError.message })
    return
  }

  const mentionCandidates: StudyMentionCandidate[] = (profiles || [])
    .filter((profile) => typeof profile.nickname === "string" && profile.nickname.trim().length > 0)
    .map((profile) => ({ id: profile.id, nickname: profile.nickname }))
  const requestedIds = new Set(requestedMentionUserIds.filter((userId) => typeof userId === "string"))
  const requestedNicknames = new Set(
    mentionCandidates
      .filter((candidate) => requestedIds.has(candidate.id))
      .map((candidate) => normalizeStudyMentionNickname(candidate.nickname).toLocaleLowerCase()),
  )
  const nicknameCounts = new Map<string, number>()
  for (const candidate of mentionCandidates) {
    const nickname = normalizeStudyMentionNickname(candidate.nickname).toLocaleLowerCase()
    nicknameCounts.set(nickname, (nicknameCounts.get(nickname) || 0) + 1)
  }
  const mentionedUserIds = findStudyMentionMatches(message, mentionCandidates)
    .filter((match) => {
      const nickname = normalizeStudyMentionNickname(match.nickname).toLocaleLowerCase()
      if (requestedNicknames.has(nickname)) return requestedIds.has(match.userId)
      return (nicknameCounts.get(nickname) || 0) === 1
    })
    .map((match) => match.userId)
    .filter((userId) => userId !== authorId)
  const uniqueMentionedUserIds = Array.from(new Set(mentionedUserIds))
  if (uniqueMentionedUserIds.length === 0) return

  // 받는 사람의 알림 설정만 본다. 보내는 사람이 자기 알림을 꺼 두었다고 멘션이 말없이 사라지면 안 된다.
  const recipientIds = new Set(
    (members || [])
      .filter((member) => uniqueMentionedUserIds.includes(member.user_id) && member.user_id !== authorId && member.notifications_enabled)
      .map((member) => member.user_id),
  )
  if (recipientIds.size === 0) return

  const { data: subscriptions, error: subscriptionsError } = await admin
    .from("push_subscriptions")
    .select("user_id")
    .in("user_id", Array.from(recipientIds))
  // 구독을 못 읽어도 알림함에는 넣는다. 푸시만 건너뛴다.
  if (subscriptionsError) console.error("study comment mention push subscription lookup failed", { studyId, authorId, message: subscriptionsError.message })
  // 알림함(벨)에는 받는 사람 모두에게 넣고, 브라우저 푸시는 구독한 사람에게만 보낸다.
  const pushReadyRecipientIds = new Set((subscriptions || []).map((subscription) => subscription.user_id))

  const preview = message.replace(/\s+/g, " ").slice(0, 180)
  const senderProfile = (profiles || []).find((profile) => profile.id === authorId)
  const senderName = senderProfile?.nickname?.trim() || "스터디원"
  const notificationRows = Array.from(recipientIds).map((recipientId) => ({
    study_id: studyId,
    recipient_id: recipientId,
    sender_id: authorId,
    type: "mention",
    title: `${room?.name || "스터디 라운지"} · 멘션`.slice(0, 120),
    body: `${senderName}님이 채팅에서 멘션했어요: ${preview}`.slice(0, 300),
    url: `/study/${studyId}?comment=${commentId}`,
    deduplication_key: `mention:${commentId}:${recipientId}`,
    push_attempted_at: new Date().toISOString(),
  }))
  const { data: notifications, error: notificationError } = await admin
    .from("study_notifications")
    .insert(notificationRows)
    .select("id,recipient_id,url,title,body")
  if (notificationError) {
    console.error("study comment mention notifications insert failed", { studyId, commentId, message: notificationError.message })
    return
  }
  if (!isWebPushConfigured()) return

  await Promise.all((notifications || []).filter((notification) => pushReadyRecipientIds.has(notification.recipient_id)).map(async (notification) => {
    try {
      const delivery = await deliverPushToUser(admin, notification.recipient_id, {
        title: notification.title,
        body: notification.body,
        url: notification.url,
        tag: `mention-${commentId}-${notification.recipient_id}`,
        urgency: "high",
      })
      if (delivery.sentCount > 0) {
        const { error: updateError } = await admin
          .from("study_notifications")
          .update({ pushed_at: new Date().toISOString() })
          .eq("id", notification.id)
        if (updateError) console.error("study comment mention push status update failed", { notificationId: notification.id, message: updateError.message })
      }
    } catch (pushError) {
      console.error("study comment mention push delivery failed", {
        notificationId: notification.id,
        recipientId: notification.recipient_id,
        error: pushError instanceof Error ? pushError.message : "unknown",
      })
    }
  }))
}

export async function verifyStudyRoomPassword(studyId: string, password: string) {
  const { supabase } = await userClient()
  const { data, error } = await supabase.rpc("verify_study_room_password", {
    target_study: studyId,
    provided_password: password,
  })
  if (error) return failure(error, "비밀번호를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.")
  if (!data) return { ok: false as const, message: "비밀번호가 올바르지 않아요." }
  revalidatePath(`/study/${studyId}`)
  return { ok: true as const }
}

export async function joinStudyRoom(studyId: string) {
  const { supabase } = await userClient()
  const { error } = await supabase.rpc("join_study_room", { target_study: studyId })
  if (error) return failure(error, "스터디룸에 참여하지 못했어요. 잠시 후 다시 시도해 주세요.")
  revalidatePath("/study")
  revalidatePath(`/study/${studyId}`)
  return { ok: true as const }
}

export async function completeGettingStartedGuide() {
  const { supabase, user } = await userClient()
  const { error } = await supabase.from("profiles").update({ guide_completed_at: new Date().toISOString() }).eq("id", user.id)
  if (error) return failure(error, "안내 완료 상태를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.")
  revalidatePath("/")
  return { ok: true as const }
}

export async function saveProblemMemo(input: ProblemMemoInput) {
  const normalized = normalizeProblemMemoInput(input)
  if (!normalized) return { ok: false as const, message: "저장할 문제 정보가 올바르지 않아요." }

  const { supabase, user } = await userClient()
  const { data: solve, error: solveError } = await supabase
    .from("solve_events")
    .select("problem_id")
    .eq("user_id", user.id)
    .eq("platform", normalized.platform)
    .eq("problem_id", normalized.problemId)
    .maybeSingle()
  if (solveError || !solve) return { ok: false as const, message: "내가 풀이한 문제에서만 메모를 작성할 수 있어요." }

  const updatedAt = new Date().toISOString()
  const { error } = await supabase.from("problem_memos").upsert({
    user_id: user.id,
    platform: normalized.platform,
    problem_id: normalized.problemId,
    algorithm_tags: normalized.algorithmTags,
    approach: normalized.approach,
    solution_code: normalized.solutionCode,
    difficulty_reason: normalized.difficultyReason,
    learnings: normalized.learnings,
    updated_at: updatedAt,
  }, { onConflict: "user_id,platform,problem_id" })
  if (error) {
    console.error("problem memo save failed", { userId: user.id, problemId: normalized.problemId, code: error.code, message: error.message })
    return { ok: false as const, message: "메모를 저장하지 못했어요. 잠시 후 다시 시도해 주세요." }
  }

  revalidatePath("/notes")
  return { ok: true as const, updatedAt }
}

export async function deleteStudyRoom(studyId: string) {
  const { supabase } = await userClient()
  const { error } = await supabase.rpc("delete_study_room", { target_study: studyId })
  if (error) return failure(error, "스터디룸을 삭제하지 못했어요. 잠시 후 다시 시도해 주세요.")
  revalidatePath("/study")
  return { ok: true as const }
}

export async function leaveStudyRoom(studyId: string) {
  const { supabase } = await userClient()
  const { error } = await supabase.rpc("leave_study_room", { target_study: studyId })
  if (error) return failure(error, "스터디룸에서 나가지 못했어요. 잠시 후 다시 시도해 주세요.")
  revalidatePath("/study")
  revalidatePath(`/study/${studyId}`)
  return { ok: true as const }
}
