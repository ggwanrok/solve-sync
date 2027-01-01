import { RespondFriendRequestButtons } from "@/components/respond-friend-request-buttons"
import { CancelFriendRequestButton } from "@/components/cancel-friend-request-button"
import type { ContributionDay } from "@/components/contribution-graph"
import type { FriendCardProfile } from "@/components/friend-card"
import { FriendList } from "@/components/friend-list"
import { FriendRequestForm } from "@/components/friend-request-form"
import { MemberProfileDialog } from "@/components/member-profile-dialog"
import { UserAvatar } from "@/components/user-avatar"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { addCalendarDays, dayKey } from "@/lib/calendar"
import { getViewer } from "@/lib/server/viewer"
import { CountBadge } from "@/components/count-badge"
import { HeroGrass, HeroPanel, HeroStat, HeroUnit } from "@/components/hero-panel"

type Profile = FriendCardProfile
type FriendContributionEvent = {
  friend_id: string
  title: string
  language: string | null
  difficulty: number | null
  accepted_at: string
  problem_id: string
}

export const metadata: Metadata = { title: "친구 | SolveSync" }

// 연속 기록은 대시보드와 같이 어제까지 풀었으면 살아 있다.
// ponytail: 잔디가 최근 16주(112일)라 그보다 긴 연속 기록은 112일로 보인다. 필요하면 DB에서 세기.
function currentStreak(days: ContributionDay[]) {
  let index = days.length - 1
  if (!days[index]?.problems.length) index -= 1
  let streak = 0
  while (index >= 0 && days[index].problems.length) {
    streak += 1
    index -= 1
  }
  return streak
}

// 첫 판: 친구 수, 오늘 푼 친구, 최근 7일 친구 풀이, 친구 중 가장 긴 연속 기록, 그리고 친구들 잔디를 합친 16주.
// 받은 친구 요청 수는 위 메뉴와 아래 받은 요청 카드에 이미 있어 여기 두지 않는다.
// 잔디를 받지 못했으면(groupContributions null) 풀이 숫자와 잔디는 비운다.
// loadFailed: 친구 목록을 못 받았다. "아직 친구가 없어요, 0명"으로 보이지 않게 숫자를 비운다.
function FriendsHero({ loadFailed, friendCount, solvedTodayCount, weekProblemCount, longestStreak, groupContributions }: {
  loadFailed: boolean
  friendCount: number
  solvedTodayCount: number
  weekProblemCount: number
  longestStreak: number
  groupContributions: ContributionDay[] | null
}) {
  const title = loadFailed
    ? "친구 목록을 불러오지 못했어요"
    : !friendCount
    ? "아직 친구가 없어요"
    : !groupContributions
      ? `친구 ${friendCount}명과 함께하고 있어요`
      : solvedTodayCount
        ? `친구 ${friendCount}명 중 ${solvedTodayCount}명이 오늘 풀었어요`
        : "오늘은 아직 푼 친구가 없어요"

  return (
    <HeroPanel titleId="friends-hero-title" title={title} aside={friendCount > 0 && groupContributions && <HeroGrass data={groupContributions} label="친구들이 최근 16주" />}>
      <HeroStat label="친구">{loadFailed ? "—" : <>{friendCount}<HeroUnit>명</HeroUnit></>}</HeroStat>
      <HeroStat label="오늘 푼 친구">{groupContributions ? <>{solvedTodayCount}<HeroUnit>명</HeroUnit></> : "—"}</HeroStat>
      <HeroStat label="최근 7일 친구 풀이">{groupContributions ? <>{weekProblemCount}<HeroUnit>문제</HeroUnit></> : "—"}</HeroStat>
      <HeroStat label="친구 최장 연속 풀이">{groupContributions ? <>{longestStreak}<HeroUnit>일</HeroUnit></> : "—"}</HeroStat>
    </HeroPanel>
  )
}

export default async function FriendsPage() {
  const { supabase, user } = await getViewer()
  if (!user) redirect("/login")
  const today = dayKey(new Date())
  const firstDate = addCalendarDays(today, -111)
  const friendQuery = () => supabase.from("friendships")
    .select("friend_id, friend:profiles!friendships_friend_id_fkey(id,handle,nickname,bio,avatar_url)")
    .eq("user_id", user.id)
  const [
    initialRelations,
    { data: incoming, error: incomingError },
    { data: outgoing, error: outgoingError },
    { data: contributionData, error: contributionError },
  ] = await Promise.all([
    friendQuery().order("sort_order", { ascending: true, nullsFirst: false }).order("created_at").order("friend_id"),
    supabase.from("friend_requests").select("id, sender:profiles!friend_requests_sender_id_fkey(id,handle,nickname,bio,avatar_url)").eq("receiver_id", user.id).eq("status", "pending").order("created_at", { ascending: false }),
    supabase.from("friend_requests").select("id, receiver:profiles!friend_requests_receiver_id_fkey(id,handle,nickname,avatar_url)").eq("sender_id", user.id).eq("status", "pending").order("created_at", { ascending: false }),
    supabase.rpc("friend_contribution_events", { first_date: firstDate }),
  ])
  // Keep existing friends visible while the ordering migration is being applied.
  const orderAvailable = !(initialRelations.error?.code === "42703" && initialRelations.error.message.includes("sort_order"))
  const { data: relations, error: relationsError } = orderAvailable
    ? initialRelations
    : await friendQuery().order("created_at").order("friend_id")
  if (relationsError) console.error("friend list lookup failed", relationsError)
  const friends = (relations || []).map((row) => row.friend as unknown as Profile).filter(Boolean)
  const receivedRequests = (incoming || []).map((row) => ({ id: row.id, profile: row.sender as unknown as Profile })).filter((row) => row.profile)
  const sentRequests = (outgoing || []).map((row) => ({ id: row.id, profile: row.receiver as unknown as Profile })).filter((row) => row.profile)
  if (contributionError) console.error("friend contribution lookup failed", contributionError)
  if (incomingError || outgoingError) console.error("friend requests lookup failed", incomingError || outgoingError)

  const problemsByFriend = new Map<string, Map<string, ContributionDay["problems"]>>()
  const contributionEvents = (contributionData || []) as FriendContributionEvent[]
  contributionEvents.forEach((event) => {
    const date = dayKey(new Date(event.accepted_at))
    const problemsByDay = problemsByFriend.get(event.friend_id) || new Map<string, ContributionDay["problems"]>()
    const problems = problemsByDay.get(date) || []
    problems.push({
      title: event.title || `문제 ${event.problem_id}`,
      language: event.language,
      difficulty: event.difficulty,
    })
    problemsByDay.set(date, problems)
    problemsByFriend.set(event.friend_id, problemsByDay)
  })

  const contributionsByFriend = new Map<string, ContributionDay[]>()
  friends.forEach((friend) => {
    const days: ContributionDay[] = []
    const problemsByDay = problemsByFriend.get(friend.id)
    let date = firstDate
    while (date <= today) {
      days.push({ date, problems: problemsByDay?.get(date) || [] })
      date = addCalendarDays(date, 1)
    }
    contributionsByFriend.set(friend.id, days)
  })

  // 친구마다 같은 날짜 범위라 칸 순서대로 합친다. 툴팁에서 누가 풀었는지 보이게 제목 앞에 이름을 붙인다.
  // 난이도로 세면 몇 명만 합쳐도 칸이 금방 가장 진해지므로, 그날 푼 친구 비율로 진하기(1~6)를 정한다.
  const friendDays = friends.map((friend) => contributionsByFriend.get(friend.id) || [])
  const groupContributions: ContributionDay[] | null = contributionError ? null : (friendDays[0] || []).map((day, index) => {
    const solvers = friendDays.filter((days) => days[index].problems.length).length
    return {
      date: day.date,
      level: solvers && Math.max(1, Math.round(solvers / friends.length * 6)),
      problems: friends.flatMap((friend, friendIndex) => friendDays[friendIndex][index].problems.map((problem) => ({
        ...problem,
        title: `${friend.nickname || friend.handle} · ${problem.title}`,
      }))),
    }
  })
  const solvedTodayCount = friendDays.filter((days) => days.at(-1)?.problems.length).length
  const weekProblemCount = friendDays.reduce((sum, days) => sum + days.slice(-7).reduce((daySum, day) => daySum + day.problems.length, 0), 0)

  return (
    <div className="page-container">
      <FriendsHero
        loadFailed={Boolean(relationsError)}
        friendCount={friends.length}
        solvedTodayCount={solvedTodayCount}
        weekProblemCount={weekProblemCount}
        longestStreak={Math.max(0, ...friendDays.map(currentStreak))}
        groupContributions={groupContributions}
      />
      <FriendRequestForm relations={{
        friendIds: friends.map((profile) => profile.id),
        sentIds: sentRequests.map((request) => request.profile.id),
        receivedIds: receivedRequests.map((request) => request.profile.id),
      }} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <FriendList
          key={user.id}
          friends={friends.map((profile) => ({ profile, contributions: contributionsByFriend.get(profile.id) || [] }))}
          canReorder={orderAvailable && !relationsError}
          loadError={!!relationsError}
        />
        <Card className="grid min-h-[26rem] grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-0 py-0 lg:min-h-0">
          <section className="flex min-h-0 flex-col gap-5 py-5">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">받은 요청</CardTitle>
              {receivedRequests.length > 0 && <CountBadge count={receivedRequests.length} />}
            </CardHeader>
            <CardContent className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
              {receivedRequests.length ? receivedRequests.map(({ id, profile }) => {
                const name = profile.nickname || profile.handle
                // 누가 보냈는지 프로필(소개)을 보고 수락할 수 있게 이름을 누르면 프로필 창이 열린다.
                return <div key={id} className="flex items-center gap-3 rounded-xl bg-muted/50 p-3">
                  <MemberProfileDialog
                    profile={{ id: profile.id, name, handle: profile.handle, bio: profile.bio, avatarUrl: profile.avatar_url }}
                    badgeLabel="받은 친구 요청"
                    triggerClassName="flex min-w-0 flex-1 items-center gap-3 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <UserAvatar name={name} imageUrl={profile.avatar_url} className="size-10" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{name}</p>
                      <p className="truncate text-xs text-muted-foreground">@{profile.handle}</p>
                    </div>
                  </MemberProfileDialog>
                  <RespondFriendRequestButtons requestId={id} />
                </div>
              }) : <p role={incomingError ? "alert" : undefined} className="my-auto py-6 text-center text-sm text-muted-foreground">{incomingError ? "받은 친구 요청을 불러오지 못했어요." : "받은 친구 요청이 없어요."}</p>}
            </CardContent>
          </section>

          <section className="flex min-h-0 flex-col gap-5 border-t py-5">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">보낸 요청</CardTitle>
              {sentRequests.length > 0 && <Badge variant="secondary">{sentRequests.length}</Badge>}
            </CardHeader>
            <CardContent className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
              {sentRequests.length ? sentRequests.map(({ id, profile }) => {
                const name = profile.nickname || profile.handle
                return <div key={id} className="flex items-center gap-3 rounded-xl bg-muted/50 p-3">
                  <UserAvatar name={name} imageUrl={profile.avatar_url} className="size-10" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{name}</p>
                    <p className="truncate text-xs text-muted-foreground">@{profile.handle}</p>
                  </div>
                  <CancelFriendRequestButton requestId={id} memberName={name} />
                </div>
              }) : <p role={outgoingError ? "alert" : undefined} className="my-auto py-6 text-center text-sm text-muted-foreground">{outgoingError ? "보낸 친구 요청을 불러오지 못했어요." : "보낸 친구 요청이 없어요."}</p>}
            </CardContent>
          </section>
        </Card>
      </div>
    </div>
  )
}
