import type { SupabaseClient } from "@supabase/supabase-js"
import { cache } from "react"
import { addCalendarDays, dayKey } from "@/lib/calendar"
import { createClient } from "@/utils/supabase/server"
import { loadProblemNotes } from "@/lib/server/problem-notes"
import type { ProblemPlatform } from "@/lib/problem-platform"
import type { ContributionDay } from "@/components/contribution-graph"
import type { StudyNotification, StudyNotificationInbox, StudyNotificationType } from "@/lib/study-notification"

export const getViewer = cache(async () => {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  const user = data?.claims.sub ? { id: data.claims.sub } : null
  return { supabase, user }
})

export const getViewerProfile = cache(async () => {
  const { supabase, user } = await getViewer()
  if (!user) return null
  const { data, error } = await supabase
    .from("profiles")
    .select("handle,nickname,bio,avatar_url,guide_completed_at,problem_memo_prompt_enabled")
    .eq("id", user.id)
    .maybeSingle()
  // 조회 실패를 "프로필 없음"으로 바꾸면 가입한 사람이 온보딩으로 보내진다. 실패는 오류 화면(error.tsx)으로 넘긴다.
  if (error) throw new Error("프로필을 불러오지 못했어요.")
  return data
})

export type ViewerExtensionDevice = {
  installation_id: string
  device_name: string
  created_at: string
  last_seen_at: string | null
}

export const getViewerExtensions = cache(async () => {
  const { supabase, user } = await getViewer()
  if (!user) return [] as ViewerExtensionDevice[]
  const { data, error } = await supabase
    .from("extension_connections")
    .select("installation_id,device_name,created_at,last_seen_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
  if (error) {
    console.error("viewer extension devices failed", error)
    return null
  }
  return (data || []) as ViewerExtensionDevice[]
})

// 받은 친구 요청 수와 알림함은 레이아웃(서버)과 /api/notifications(벨을 열 때 새로 받기)가 함께 쓴다.
export async function loadPendingFriendRequestCount(supabase: SupabaseClient, userId: string) {
  const { count, error } = await supabase
    .from("friend_requests")
    .select("id", { count: "exact", head: true })
    .eq("receiver_id", userId)
    .eq("status", "pending")
  if (error) {
    console.error("pending friend request count failed", error)
    return 0
  }
  return count || 0
}

export const getPendingFriendRequestCount = cache(async () => {
  const { supabase, user } = await getViewer()
  if (!user) return 0
  return loadPendingFriendRequestCount(supabase, user.id)
})

type StudyNotificationRow = {
  id: string
  study_id: string
  type: StudyNotificationType
  title: string
  body: string
  url: string
  created_at: string
  read_at: string | null
}

export async function loadStudyNotificationInbox(supabase: SupabaseClient): Promise<StudyNotificationInbox> {
  const [notifications, unread] = await Promise.all([
    supabase.rpc("my_study_notifications", { result_limit: 30 }),
    supabase.rpc("unread_study_notification_count"),
  ])
  if (notifications.error || unread.error) {
    console.error("study notification inbox failed", notifications.error || unread.error)
    return { items: [], unreadCount: 0, failed: true }
  }

  const items: StudyNotification[] = ((notifications.data || []) as StudyNotificationRow[]).map((item) => ({
    id: item.id,
    studyId: item.study_id,
    type: item.type,
    title: item.title,
    body: item.body,
    url: item.url,
    createdAt: item.created_at,
    readAt: item.read_at,
  }))
  return { items, unreadCount: Number(unread.data) || 0 }
}

export const getViewerStudyNotifications = cache(async (): Promise<StudyNotificationInbox> => {
  const { supabase, user } = await getViewer()
  if (!user) return { items: [], unreadCount: 0 }
  return loadStudyNotificationInbox(supabase)
})

type ViewerRecentSolve = {
  platform: ProblemPlatform
  tier: number | null
  title: string
  language: string | null
  difficulty: number | null
  accepted_at: string
  problem_id: string
}

// 최근 16주 날짜별 풀이(잔디). 프로필 메뉴와 대시보드 첫 판이 같이 쓴다. 마지막 칸이 오늘이다.
export const getViewerContributions = cache(async (): Promise<ContributionDay[]> => {
  const { supabase, user } = await getViewer()
  if (!user) return []

  const today = dayKey(new Date())
  const firstDate = addCalendarDays(today, -111)
  const { data, error } = await supabase
    .from("solve_events")
    .select("platform,tier,title,language,difficulty,accepted_at,problem_id")
    .eq("user_id", user.id)
    .gte("accepted_at", `${firstDate}T00:00:00+09:00`)
    .order("accepted_at", { ascending: true })
  // 못 받으면 빈 잔디를 그리지 않는다. 첫 판은 잔디를 숨기고, 인사말이 "오늘 안 풀었다"고 잘못 말하지 않는다.
  if (error) {
    console.error("viewer contributions lookup failed", { message: error.message })
    return []
  }

  const problemsByDay = new Map<string, ContributionDay["problems"]>()
  for (const solve of (data || []) as ViewerRecentSolve[]) {
    const date = dayKey(new Date(solve.accepted_at))
    const problems = problemsByDay.get(date) || []
    problems.push({
      title: solve.title || `문제 ${solve.problem_id}`,
      language: solve.language,
      difficulty: solve.difficulty,
      platform: solve.platform,
      tier: solve.tier,
    })
    problemsByDay.set(date, problems)
  }
  const days: ContributionDay[] = []
  for (let date = firstDate; date <= today; date = addCalendarDays(date, 1)) {
    days.push({ date, problems: problemsByDay.get(date) || [] })
  }
  return days
})

export const getViewerProblemNotes = cache(async () => {
  const { supabase, user } = await getViewer()
  if (!user) return []
  return loadProblemNotes(supabase, user.id)
})
