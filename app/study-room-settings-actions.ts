"use server"

import { revalidatePath } from "next/cache"
import { getViewer } from "@/lib/server/viewer"
import { normalizeStudyRoomSettings } from "@/lib/study-room-settings"

// DB 함수의 오류 문구는 한국어로 맞춰 두었다. 영어 원문(네트워크·권한 오류 등)은 화면에 그대로 내보내지 않는다.
function koreanMessage(message: string | undefined, fallback: string) {
  return message && /[가-힣]/.test(message) ? message : fallback
}

export async function updateStudyRoomSettings(input: unknown) {
  const { supabase, user } = await getViewer()
  if (!user) return { ok: false as const, message: "로그인이 필요해요." }

  const settings = normalizeStudyRoomSettings(input)
  if (!settings) return { ok: false as const, message: "스터디룸 설정을 확인해 주세요." }

  const { error } = await supabase.rpc("update_study_room", {
    target_study: settings.studyId,
    room_name: settings.name,
    room_description: settings.description,
    room_is_private: settings.isPrivate,
    room_password: settings.password,
  })
  if (error) {
    console.error("study room settings update failed", { userId: user.id, studyId: settings.studyId, code: error.code, message: error.message })
    return { ok: false as const, message: koreanMessage(error.message, "스터디룸 설정을 저장하지 못했어요.") }
  }

  revalidatePath("/study")
  revalidatePath(`/study/${settings.studyId}`)
  return { ok: true as const }
}

// 방장을 다른 멤버에게 넘긴다(flow-fixes.sql transfer_study_room_ownership). 넘긴 뒤에는 방을 나갈 수 있다.
export async function transferStudyRoomOwnership(studyId: string, newOwnerId: string) {
  const { supabase, user } = await getViewer()
  if (!user) return { ok: false as const, message: "로그인이 필요해요." }
  const { error } = await supabase.rpc("transfer_study_room_ownership", { target_study: studyId, new_owner: newOwnerId })
  if (error) {
    console.error("study room ownership transfer failed", { userId: user.id, studyId, code: error.code, message: error.message })
    return { ok: false as const, message: koreanMessage(error.message, "방장을 넘기지 못했어요. 잠시 후 다시 시도해 주세요.") }
  }
  revalidatePath("/study")
  revalidatePath(`/study/${studyId}`)
  return { ok: true as const }
}
