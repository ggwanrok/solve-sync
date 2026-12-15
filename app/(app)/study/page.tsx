import { ChevronLeft, ChevronRight, Search, Users } from "lucide-react"
import Link from "next/link"
import { CreateStudyDialog } from "@/components/create-study-dialog"
import { StudyDifficultySelect } from "@/components/study-difficulty-select"
import { StudyDirectoryForm, StudyDirectorySubmitButton } from "@/components/study-directory-form"
import { StudyDirectoryViewToggle } from "@/components/study-directory-view-toggle"
import { StudyRoomGrid, type StudyRoomDirectoryItem } from "@/components/study-room-grid"
import { StudySearchFieldMenu, type StudySearchField } from "@/components/study-search-field-menu"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { DIFFICULTY_LEVELS } from "@/lib/difficulty"
import { parseStudyDirectoryView, parseStudyMinDifficulty, studyDirectoryHref } from "@/lib/study-directory-view"
import { redirect } from "next/navigation"
import { HeroPanel, HeroStat, HeroUnit } from "@/components/hero-panel"
import { getViewer, getViewerContributions } from "@/lib/server/viewer"

type StudySearchParams = {
  field?: string
  query?: string
  page?: string
  minDifficulty?: string
  view?: string
}
type StudyRoomDirectory = {
  rooms: StudyRoomDirectoryItem[]
  total: number
  page: number
  pageSize: number
}
type MembershipOrderRow = { study_id: string; sort_order: number | null; joined_at: string }

const PAGE_SIZE = 12

type JoinedRoomProgress = { id: string; name: string; period: "daily" | "weekly"; goal: number; solved: number | null; isOwner: boolean }

// 첫 판: 참여 중인 방마다 이번 주기(오늘 또는 이번 주)에 내가 채운 문제 수. 방 상세와 같은 함수로 센다.
// 순서는 참여 중인 스터디룸 목록과 같다(내가 정한 순서). 진행도를 못 받은 방은 null로 둔다.
async function loadJoinedRoomProgress(supabase: Awaited<ReturnType<typeof getViewer>>["supabase"], userId: string): Promise<JoinedRoomProgress[] | null> {
  const { data, error } = await supabase.rpc("study_room_directory", {
    directory_field: "title",
    directory_query: "",
    page_number: 1,
    page_size: 50,
    difficulty_levels: [...DIFFICULTY_LEVELS],
    joined_only: true,
  })
  if (error) {
    console.error("joined study rooms lookup failed", error)
    return null
  }
  const rooms = (data as unknown as StudyRoomDirectory | null)?.rooms || []
  const progress = await Promise.all(rooms.map((room) => supabase.rpc("study_member_goal_progress", { target_study: room.id })))
  return rooms.map((room, index) => {
    const { data: rows, error: progressError } = progress[index]
    const mine = (rows as Array<{ user_id: string; solved_count: number }> | null)?.find((row) => row.user_id === userId)
    return {
      id: room.id,
      name: room.name,
      period: room.goal_period,
      goal: room.goal_count,
      solved: progressError ? null : Number(mine?.solved_count ?? 0),
      isOwner: room.owner_id === userId,
    }
  })
}

function StudyHero({ rooms, todaySolved }: { rooms: JoinedRoomProgress[]; todaySolved: number }) {
  const achieved = rooms.filter((room) => room.solved !== null && room.solved >= room.goal).length
  const visibleRooms = rooms.slice(0, 3)
  const title = !rooms.length
    ? "아직 참여 중인 스터디룸이 없어요"
    : achieved === rooms.length
      ? `참여 중인 ${rooms.length}곳의 목표를 모두 채웠어요`
      : `참여 중인 ${rooms.length}곳 중 ${achieved}곳의 목표를 채웠어요`

  return (
    <HeroPanel
      titleId="study-hero-title"
      title={title}
      aside={rooms.length > 0 && (
        <div className="-mx-3 lg:w-80">
          <ul className="space-y-0.5">
            {visibleRooms.map((room) => (
              <li key={room.id}>
                <Link href={`/study/${room.id}`} className="block rounded-lg px-3 py-1.5 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate font-medium">{room.name}</span>
                    <span className="shrink-0 text-xs tabular-nums text-hero-foreground/80">{room.period === "daily" ? "오늘" : "이번 주"} {room.solved ?? "—"}/{room.goal}</span>
                  </span>
                  <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-white/15">
                    <span className="block h-full rounded-full bg-white" style={{ width: `${Math.min((room.solved ?? 0) / room.goal, 1) * 100}%` }} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {rooms.length > visibleRooms.length && <Link href={studyDirectoryHref({ field: "title", query: "", minDifficulty: 0, view: "joined" })} className="mt-1 inline-block rounded-md px-3 py-1 text-xs text-hero-foreground/80 underline-offset-4 hover:text-hero-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">나머지 {rooms.length - visibleRooms.length}곳 보기</Link>}
        </div>
      )}
    >
      <HeroStat label="참여 중">{rooms.length}<HeroUnit>곳</HeroUnit></HeroStat>
      <HeroStat label="목표 채운 곳">{achieved}<HeroUnit>곳</HeroUnit></HeroStat>
      <HeroStat label="내가 방장">{rooms.filter((room) => room.isOwner).length}<HeroUnit>곳</HeroUnit></HeroStat>
      <HeroStat label="오늘 푼 문제">{todaySolved}<HeroUnit>문제</HeroUnit></HeroStat>
    </HeroPanel>
  )
}

export default async function StudyListPage({
  searchParams,
}: {
  searchParams: Promise<StudySearchParams>
}) {
  const params = await searchParams
  const field: StudySearchField = ["title", "description", "owner"].includes(params.field || "")
    ? params.field as StudySearchField
    : "title"
  const query = (params.query || "").trim()
  const parsedPage = Number.parseInt(params.page || "1", 10)
  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1
  const minDifficulty = parseStudyMinDifficulty(params.minDifficulty)
  const difficulties = DIFFICULTY_LEVELS.filter((level) => level >= minDifficulty)
  const view = parseStudyDirectoryView(params.view)
  const joinedOnly = view === "joined"
  const { supabase, user } = await getViewer()
  if (!user) redirect("/login")
  const membershipOrderPromise = joinedOnly
    ? supabase.from("study_members").select("study_id,sort_order,joined_at").eq("user_id", user.id)
    : Promise.resolve({ data: [] as MembershipOrderRow[], error: null })
  const [
    { data, error },
    { data: membershipOrderData, error: membershipOrderError },
    joinedRoomProgress,
    contributions,
  ] = await Promise.all([
    supabase.rpc("study_room_directory", {
      directory_field: field,
      directory_query: query,
      page_number: page,
      page_size: PAGE_SIZE,
      difficulty_levels: difficulties,
      joined_only: joinedOnly,
    }),
    membershipOrderPromise,
    loadJoinedRoomProgress(supabase, user.id),
    getViewerContributions(),
  ])
  if (error) throw new Error(`스터디룸 목록을 불러오지 못했어요: ${error.message}`)

  const membershipRows = (membershipOrderData || []) as MembershipOrderRow[]
  const compareDefaultOrder = (first: MembershipOrderRow, second: MembershipOrderRow) =>
    Date.parse(first.joined_at) - Date.parse(second.joined_at) || first.study_id.localeCompare(second.study_id)
  const defaultJoinedRoomIds = [...membershipRows].sort(compareDefaultOrder).map((membership) => membership.study_id)
  const joinedRoomIds = [...membershipRows]
    .sort((first, second) => {
      const firstOrder = first.sort_order ?? Number.MAX_SAFE_INTEGER
      const secondOrder = second.sort_order ?? Number.MAX_SAFE_INTEGER
      return firstOrder - secondOrder || compareDefaultOrder(first, second)
    })
    .map((membership) => membership.study_id)
  const orderAvailable = !membershipOrderError
  if (membershipOrderError && !(membershipOrderError.code === "42703" && membershipOrderError.message.includes("sort_order"))) {
    console.error("study room order lookup failed", membershipOrderError)
  }

  const directory = data as unknown as StudyRoomDirectory | null
  const studyRooms = directory?.rooms || []
  const total = Number(directory?.total || 0)
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  if (page > totalPages) redirect(studyDirectoryHref({ field, query, page: totalPages, minDifficulty, view }))

  const firstVisiblePage = Math.max(1, Math.min(page - 2, totalPages - 4))
  const visiblePages = Array.from(
    { length: Math.min(5, totalPages) },
    (_, index) => firstVisiblePage + index,
  )
  const hasSearchFilters = Boolean(query) || minDifficulty > 0
  const directoryLabel = joinedOnly ? "참여 중인 스터디룸" : "전체 스터디룸"
  const resetHref = studyDirectoryHref({ field: "title", query: "", minDifficulty: 0, view })
  const joinedHref = studyDirectoryHref({ field, query, minDifficulty, view: "joined" })
  const allHref = studyDirectoryHref({ field, query, minDifficulty, view: "all" })

  return (
    <div className="page-container">
      {joinedRoomProgress && <StudyHero rooms={joinedRoomProgress} todaySolved={contributions.at(-1)?.problems.length ?? 0} />}
      <StudyDirectoryForm key={`${field}:${query}:${page}:${minDifficulty}:${view}`} className="panel p-4 sm:p-5">
        <input type="hidden" name="view" value={view} />
        <div className="grid grid-cols-2 items-center gap-3 md:grid-cols-[11rem_9rem_minmax(0,1fr)_auto]">
          <StudySearchFieldMenu key={field} defaultValue={field} />
          <StudyDifficultySelect key={minDifficulty} defaultValue={minDifficulty} />
          <div className="col-span-2 flex min-w-0 gap-3 md:contents">
            <div className="relative min-w-0 flex-1 md:col-start-3 md:row-start-1">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input key={params.query || "empty-query"} name="query" defaultValue={params.query || ""} placeholder="스터디룸 검색" aria-label="스터디룸 검색" className="border-input pl-10 shadow-none ring-0 focus-visible:ring-2" />
            </div>
            <StudyDirectorySubmitButton className="h-11 shrink-0 md:col-start-4 md:row-start-1" />
          </div>
        </div>
        {hasSearchFilters && <Button render={<Link href={resetHref} />} nativeButton={false} type="button" variant="outline" className="mt-3">필터 초기화</Button>}
      </StudyDirectoryForm>

      <StudyRoomGrid
        key={`${user.id}-${view}`}
        rooms={studyRooms}
        currentUserId={user.id}
        joinedRoomIds={joinedRoomIds}
        defaultJoinedRoomIds={defaultJoinedRoomIds}
        canReorder={joinedOnly && orderAvailable}
        directorySummary={hasSearchFilters ? `${directoryLabel} 검색 결과 ${total}개` : `${directoryLabel} ${total}개`}
        toolbarStart={<StudyDirectoryViewToggle joinedHref={joinedHref} allHref={allHref} joinedOnly={joinedOnly} />}
        toolbarEnd={<CreateStudyDialog />}
      >
        {query && <p className="text-sm text-muted-foreground"><span className="font-medium text-foreground">‘{query}’</span>에 해당하는 스터디룸이에요.</p>}
      </StudyRoomGrid>

      {studyRooms.length === 0 && (
        <div className="empty-state">
          {hasSearchFilters ? <Search className="mx-auto mb-3 size-8 text-muted-foreground/50" /> : <Users className="mx-auto mb-3 size-8 text-muted-foreground/50" />}
          {/* 다음 행동(모두 둘러보기, 스터디룸 만들기, 필터 초기화)은 바로 위 도구 막대에 있으므로 버튼을 겹쳐 두지 않고 가리키기만 한다. */}
          <p className="text-sm font-medium">
            {hasSearchFilters
              ? "검색 결과가 없어요."
              : joinedOnly
                ? "참여 중인 스터디룸이 없어요."
                : "아직 열린 스터디룸이 없어요."}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {hasSearchFilters
              ? "다른 검색어나 검색 조건을 사용해보세요."
              : joinedOnly
                ? "모두 둘러보기에서 함께할 스터디룸을 찾아보세요."
                : "스터디룸 만들기로 첫 스터디룸을 열어 보세요."}
          </p>
        </div>
      )}

      {totalPages > 1 && (
        <nav className="flex items-center justify-center gap-1" aria-label="스터디룸 페이지">
          {page > 1 ? (
            <Button render={<Link href={studyDirectoryHref({ field, query, page: page - 1, minDifficulty, view })} />} nativeButton={false} variant="outline" size="icon" aria-label="이전 페이지"><ChevronLeft className="size-4" /></Button>
          ) : (
            <Button type="button" variant="outline" size="icon" aria-label="이전 페이지" disabled><ChevronLeft className="size-4" /></Button>
          )}
          {visiblePages.map((pageNumber) => (
            <Button
              key={pageNumber}
              render={<Link href={studyDirectoryHref({ field, query, page: pageNumber, minDifficulty, view })} />}
              nativeButton={false}
              variant={pageNumber === page ? "default" : "outline"}
              size="icon"
              aria-label={`${pageNumber}페이지`}
              aria-current={pageNumber === page ? "page" : undefined}
            >
              {pageNumber}
            </Button>
          ))}
          {page < totalPages ? (
            <Button render={<Link href={studyDirectoryHref({ field, query, page: page + 1, minDifficulty, view })} />} nativeButton={false} variant="outline" size="icon" aria-label="다음 페이지"><ChevronRight className="size-4" /></Button>
          ) : (
            <Button type="button" variant="outline" size="icon" aria-label="다음 페이지" disabled><ChevronRight className="size-4" /></Button>
          )}
        </nav>
      )}
    </div>
  )
}
