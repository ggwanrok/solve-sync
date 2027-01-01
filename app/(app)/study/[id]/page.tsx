import type { Metadata } from "next"
import { cache } from "react"
import { ArrowLeft, Crown } from "lucide-react"
import Link from "next/link"
import { notFound } from "next/navigation"
import { StudyLounge, type LoungeProfile } from "@/components/study-lounge"
import { StudyProgress } from "@/components/study-progress"
import { JoinStudyRoomButton } from "@/components/join-study-room-button"
import { StudyRoomPasswordForm } from "@/components/study-room-password-form"
import { StudyRoomMembershipActions } from "@/components/study-room-membership-actions"
import { StudyRoomSettingsDialog } from "@/components/study-room-settings-dialog"
import { StudyRoomMembers, type StudyMemberFriendStatus } from "@/components/study-room-members"
import { StudyNotificationToggle } from "@/components/study-notification-toggle"
import { StudyDailyChampionBanner } from "@/components/study-daily-champion"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { HeroPanel, HeroStat, HeroUnit } from "@/components/hero-panel"
import { getViewer } from "@/lib/server/viewer"
import type { StudyDailyChampion, StudyRoomDetailData } from "@/lib/study-room-data"
import { studyDifficultyLabel } from "@/lib/problem-platform"
import { isUuid } from "@/lib/study-room-settings"

// 탭 제목(방 이름)과 화면이 같은 방 정보를 한 번만 받는다.
const getRoomDetail = cache(async (id: string) => {
  const { supabase } = await getViewer()
  return supabase.rpc("study_room_detail", { target_study: id })
})

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  if (!isUuid(id)) return { title: "스터디룸 | SolveSync" }
  const { data } = await getRoomDetail(id)
  const name = (data as unknown as StudyRoomDetailData | null)?.room?.name
  return { title: name ? `${name} | SolveSync` : "스터디룸 | SolveSync" }
}

export default async function StudyDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  // 잘린 공유 링크처럼 형식이 틀린 주소는 오류 화면이 아니라 "찾을 수 없음"으로 보낸다(DB가 형식 오류를 낸다).
  if (!isUuid(id)) notFound()
  const { supabase, user } = await getViewer()
  const { data, error } = await getRoomDetail(id)
  if (error) throw new Error(`스터디룸 정보를 불러오지 못했어요: ${error.message}`)
  const detail = data as unknown as StudyRoomDetailData
  const room = detail?.room
  if (!room) notFound()
  const isMember = Boolean(detail.isMember)
  const canView = Boolean(detail.canView)

  const otherMemberIds = (detail.members || [])
    .map((member) => member.userId)
    .filter((memberId) => memberId !== user?.id)
  const friendIds = new Set<string>()
  const outgoingRequestIds = new Map<string, string>()
  const incomingRequestIds = new Map<string, string>()
  const notificationSettings = new Map<string, { enabled: boolean; lastPokedAt: string | null }>()
  let dailyChampions: StudyDailyChampion[] = []

  const [relationships, memberOnly] = await Promise.all([
    user && otherMemberIds.length > 0 ? Promise.all([
      supabase.from("friendships").select("friend_id").eq("user_id", user.id).in("friend_id", otherMemberIds),
      supabase.from("friend_requests").select("id,receiver_id").eq("sender_id", user.id).eq("status", "pending").in("receiver_id", otherMemberIds),
      supabase.from("friend_requests").select("id,sender_id").eq("receiver_id", user.id).eq("status", "pending").in("sender_id", otherMemberIds),
    ]) : null,
    isMember ? Promise.all([
      supabase.rpc("study_room_notification_settings", { target_study: id }),
      supabase.rpc("study_daily_champions", { target_study: id }),
    ]) : null,
  ])

  if (relationships) {
    const [friendships, outgoingRequests, incomingRequests] = relationships
    const relationshipError = friendships.error || outgoingRequests.error || incomingRequests.error
    if (relationshipError) throw new Error(`참가자 친구 상태를 불러오지 못했어요: ${relationshipError.message}`)

    for (const friendship of friendships.data || []) friendIds.add(friendship.friend_id)
    for (const request of outgoingRequests.data || []) outgoingRequestIds.set(request.receiver_id, request.id)
    for (const request of incomingRequests.data || []) incomingRequestIds.set(request.sender_id, request.id)
  }

  if (memberOnly) {
    const [settingsResult, championResult] = memberOnly
    const { data: settings, error: settingsError } = settingsResult
    if (settingsError) throw new Error(`스터디 알림 설정을 불러오지 못했어요: ${settingsError.message}`)
    for (const setting of settings || []) {
      notificationSettings.set(setting.user_id, {
        enabled: Boolean(setting.notifications_enabled),
        lastPokedAt: setting.last_poked_at || null,
      })
    }
    if (championResult.error) {
      console.error("daily study champion failed", championResult.error)
    } else {
      dailyChampions = ((championResult.data || []) as Array<{ user_id: string; handle: string; nickname: string; avatar_url: string | null; solved_count: number }>).map((champion) => ({
        userId: champion.user_id,
        handle: champion.handle,
        nickname: champion.nickname,
        avatarUrl: champion.avatar_url,
        solvedCount: Number(champion.solved_count),
      }))
    }
  }

  const progressByUser = new Map<string, number>(
    (detail.progress || []).map((item) => [item.userId, Number(item.solvedCount)]),
  )

  const membersWithFriendStatus = (detail.members || []).map((member) => {
    let friendStatus: StudyMemberFriendStatus = "none"
    if (member.userId === user?.id) friendStatus = "self"
    else if (friendIds.has(member.userId)) friendStatus = "friend"
    else if (incomingRequestIds.has(member.userId)) friendStatus = "incoming_pending"
    else if (outgoingRequestIds.has(member.userId)) friendStatus = "outgoing_pending"

    return {
      userId: member.userId,
      role: member.role,
      profile: member.profile,
      friendStatus,
      friendRequestId: incomingRequestIds.get(member.userId),
      notificationsEnabled: notificationSettings.get(member.userId)?.enabled || false,
      lastPokedAt: notificationSettings.get(member.userId)?.lastPokedAt || null,
    }
  })

  const memberProfiles: Record<string, LoungeProfile | null> = Object.fromEntries(
    (detail.members || []).map((member) => [member.userId, member.profile]),
  )
  const currentProgressMembers = (detail.members || []).map((member) => ({
    userId: member.userId,
    role: member.role,
    profile: member.profile,
    solvedCount: progressByUser.get(member.userId) || 0,
  }))
  const currentUserNotificationsEnabled = user ? notificationSettings.get(user.id)?.enabled || false : false
  const myProgress = user ? progressByUser.get(user.id) || 0 : 0
  const achievedMembers = currentProgressMembers.filter((member) => member.solvedCount >= room.goalCount).length

  if (!canView) {
    return (
      <div className="page-container">
        <Button render={<Link href="/study" />} nativeButton={false} variant="ghost" size="sm" className="-ml-3 w-fit gap-1.5"><ArrowLeft className="size-4" />스터디룸 목록</Button>
        <StudyRoomPasswordForm studyId={id} roomName={room.name} />
      </div>
    )
  }

  return (
    <div className="page-container">
      <div className="flex items-center justify-between gap-3">
        <Button render={<Link href="/study" />} nativeButton={false} variant="ghost" size="sm" className="-ml-3 w-fit gap-1.5"><ArrowLeft className="size-4" />스터디룸 목록</Button>
        <div className="flex items-center gap-2">
          {room.ownerId === user?.id && (
            <StudyRoomSettingsDialog
              studyId={id}
              initialName={room.name}
              initialDescription={room.description}
              initialIsPrivate={room.isPrivate}
              otherMembers={(detail.members || []).filter((member) => member.userId !== user?.id).map((member) => ({
                userId: member.userId,
                // 표시 이름은 겹칠 수 있어 아이디를 함께 적는다(잘못 넘기면 되돌릴 수 있는 사람이 새 방장뿐이다)
                name: member.profile?.handle ? `${member.profile.nickname || member.profile.handle} (@${member.profile.handle})` : member.profile?.nickname || "멤버",
              }))}
              memberCount={detail.members.length}
            />
          )}
          <StudyRoomMembershipActions studyId={id} isOwner={room.ownerId === user?.id} isMember={isMember} />
        </div>
      </div>
      <HeroPanel
        titleId="study-room-title"
        title={room.name}
        large
        subtitle={<>{room.ownerId === user?.id && <span className="mr-2 inline-flex items-center gap-1 rounded-md bg-white/15 px-1.5 py-0.5 align-[1px] text-xs font-medium text-hero-foreground"><Crown className="size-3" />방장</span>}{room.description}</>}
        action={isMember ? <StudyNotificationToggle studyId={id} initialEnabled={currentUserNotificationsEnabled} /> : <JoinStudyRoomButton studyId={id} />}
        aside={dailyChampions.length > 0 && <StudyDailyChampionBanner champions={dailyChampions} className="w-full lg:w-80" />}
      >
        <HeroStat label={`${room.goalPeriod === "daily" ? "매일" : "매주"} 목표`}>{room.goalCount}<HeroUnit>문제</HeroUnit></HeroStat>
        {isMember ? (
          <>
            <HeroStat label={`${room.goalPeriod === "daily" ? "오늘" : "이번 주"} 내 진행`}>{myProgress}<HeroUnit>/ {room.goalCount}문제</HeroUnit></HeroStat>
            <HeroStat label="목표 채운 멤버">{achievedMembers}<HeroUnit>/ {detail.members.length}명</HeroUnit></HeroStat>
          </>
        ) : (
          <HeroStat label="멤버">{detail.members.length}<HeroUnit>명</HeroUnit></HeroStat>
        )}
        <HeroStat label="난이도"><span className="text-xl font-semibold tracking-normal">{studyDifficultyLabel(room.minDifficulty)}</span></HeroStat>
      </HeroPanel>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2"><StudyProgress studyId={id} goalPeriod={room.goalPeriod} goalCount={room.goalCount} currentMembers={currentProgressMembers} currentPeriod={detail.currentPeriod} canViewProgress={isMember} /></div>
        <div className="flex flex-col gap-6">
          <StudyRoomMembers studyId={id} members={membersWithFriendStatus} currentUserId={user!.id} isCurrentUserMember={isMember} currentUserNotificationsEnabled={currentUserNotificationsEnabled} />
          {isMember ? <StudyLounge studyId={id} currentUserId={user!.id} memberProfiles={memberProfiles} /> : <Card className="h-fit"><CardContent className="p-5 text-center"><p className="text-sm font-medium">스터디 라운지는 멤버 전용이에요.</p><p className="mt-1 text-xs text-muted-foreground">참여하면 멤버들과 메시지를 나눌 수 있어요.</p></CardContent></Card>}
        </div>
      </div>
    </div>
  )
}
