"use client"

import { MetaList } from "@/components/meta-list"
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react"
import { motion } from "motion/react"
import { LoaderCircle } from "lucide-react"
import { loadDashboardRanking } from "@/app/dashboard-actions"
import { DashboardPagination } from "@/components/dashboard-pagination"
import { AnimatedNumber } from "@/components/animated-number"
import { PodiumHoloBadge, PodiumHoloCard } from "@/components/podium-holo"
import { bojTierRangeLabel } from "@/lib/problem-platform"
import { MemberProfileDialog } from "@/components/member-profile-dialog"
import { RankingFormulaHelp } from "@/components/ranking-formula-help"
import { UserAvatar } from "@/components/user-avatar"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { ContributionDay } from "@/components/contribution-graph"
import { HeroGrass, HeroPanel, HeroStat, HeroUnit } from "@/components/hero-panel"
import { cn } from "@/lib/utils"
import { DURATION, EASE, usePageTurn } from "@/lib/motion"
import { DASHBOARD_PAGE_SIZE, DASHBOARD_RANKING_LABELS, isPodiumRank, type DashboardRankingType, type DashboardRankingPage, type DashboardResult, type ViewerRanking } from "@/lib/dashboard"
import { useActionTransition } from "@/lib/use-pending-action"

const levelColor = [
  "var(--difficulty-0)",
  "var(--difficulty-1)",
  "var(--difficulty-2)",
  "var(--difficulty-3)",
  "var(--difficulty-4)",
  "var(--difficulty-5)",
] as const

function formatScore(value: number) {
  return new Intl.NumberFormat("ko-KR").format(value)
}

type DashboardSummaryFigures = { totalSolved: number; currentStreak: number }

// 연속 기록은 어제까지 풀었으면 살아 있다(dashboard_solve_summary). 오늘 푼 수는 잔디의 마지막 칸.
// todayCount가 null이면 잔디를 못 받아 오늘 푼 수를 모른다. 이때는 오늘 이야기를 하지 않는다.
function greeting(name: string, streak: number | null, todayCount: number | null) {
  const who = name ? `${name}님, ` : ""
  if (todayCount === null) return streak ? `${who}${streak}일 연속 기록 중이에요` : name ? `${name}님의 기록` : "나의 기록"
  if (todayCount > 0 && streak && streak >= 2) return `${who}${streak}일째 이어서 풀고 있어요`
  if (todayCount > 0) return `${who}오늘 ${todayCount}문제 풀었어요`
  if (streak) return `${who}오늘 풀면 ${streak + 1}일째예요`
  return `${who}오늘은 아직 푼 문제가 없어요`
}

// 대시보드 첫 판: 인사, 숫자 넷, 최근 16주 잔디.
// unavailable: 랭킹을 불러오지 못했다. 이때는 "집계 전"이 아니라 "—"로 둔다.
function DashboardHero({ name, contributions, ranking, unavailable, summary, rankingType }: {
  name: string
  contributions: ContributionDay[]
  ranking: ViewerRanking | null
  unavailable: boolean
  summary: DashboardSummaryFigures | null
  rankingType: DashboardRankingType
}) {
  const label = DASHBOARD_RANKING_LABELS[rankingType]
  const podiumRank = isPodiumRank(ranking?.rankingPosition) ? ranking!.rankingPosition : null
  const todayCount = contributions.length ? contributions.at(-1)!.problems.length : null

  return (
    <HeroPanel
      titleId="dashboard-greeting"
      title={greeting(name, summary?.currentStreak ?? null, todayCount)}
      action={<RankingFormulaHelp className="text-hero-foreground/80 hover:bg-white/15 hover:text-hero-foreground data-popup-open:bg-white/15 data-popup-open:text-hero-foreground" />}
      aside={contributions.length > 0 && <HeroGrass data={contributions} />}
    >
      {/* 1~3위는 순위 칸만 홀로그램 카드로 바뀐다. 음수 여백으로 다른 칸과 같은 줄 높이를 차지해,
          알고리즘/SQL을 바꿀 때 첫 판 높이가 달라지지 않게 한다. */}
      {podiumRank ? (
        <div className="-my-2.5 sm:-my-4">
          <PodiumHoloCard label={`${label} 순위`}>
            <span className="text-3xl leading-none font-extrabold text-foreground sm:text-4xl">{podiumRank}</span>
            <span className="text-sm text-muted-foreground">위</span>
          </PodiumHoloCard>
        </div>
      ) : (
        <HeroStat label={`${label} 순위`}>
          {ranking?.rankingPosition
            ? <><AnimatedNumber value={ranking.rankingPosition} /><HeroUnit>위</HeroUnit></>
            : unavailable ? "—" : <span className="text-2xl font-semibold text-hero-foreground/80">집계 전</span>}
        </HeroStat>
      )}
      <HeroStat label={`${label} 점수`}>
        {ranking ? <><AnimatedNumber value={ranking.rankingScore} /><HeroUnit>점</HeroUnit></> : unavailable ? "—" : <>0<HeroUnit>점</HeroUnit></>}
      </HeroStat>
      <HeroStat label="총 푼 문제">
        {summary ? <><AnimatedNumber value={summary.totalSolved} /><HeroUnit>문제</HeroUnit></> : "—"}
      </HeroStat>
      <HeroStat label="연속 풀이">
        {summary ? <><AnimatedNumber value={summary.currentStreak} /><HeroUnit>일</HeroUnit></> : "—"}
      </HeroStat>
    </HeroPanel>
  )
}

const NO_LEVELS: ViewerRanking["levelSolved"] = [0, 0, 0, 0, 0, 0]

// 단계별 풀이를 한 줄 막대로. 알고리즘은 백준 풀이도 환산 Lv 칸에 들어가므로 칸마다 백준 티어 범위를 함께 적는다.
// 머리의 알고리즘/SQL 전환은 이 판만이 아니라 위 첫 판의 순위·점수와 아래 랭킹까지 함께 바꾼다.
function LevelBreakdown({ ranking, rankingType, pending, onTypeChange }: {
  ranking: ViewerRanking | null
  rankingType: DashboardRankingType
  pending: boolean
  onTypeChange: (rankingType: DashboardRankingType) => void
}) {
  const counts = ranking?.levelSolved ?? NO_LEVELS
  const levelTotal = counts.reduce((sum, count) => sum + count, 0)
  // 총수는 난이도 미확인까지 포함한다(프로필 창, 첫 판과 같은 수).
  const total = ranking?.totalSolved ?? 0
  const showTierRange = rankingType === "algorithm"

  return (
    <section aria-labelledby="level-breakdown-title" className="panel p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id="level-breakdown-title" className="text-sm font-semibold">{DASHBOARD_RANKING_LABELS[rankingType]} 단계별 풀이</h2>
          <p className="text-xs text-muted-foreground"><MetaList items={[`총 ${formatScore(total)}문제`, !!ranking?.unknownSolved && `난이도 미확인 ${ranking.unknownSolved}문제`]} /></p>
        </div>
        <div role="group" aria-label="랭킹 유형" className="flex gap-1">
          {(["algorithm", "sql"] as const).map((type) => (
            <button
              key={type}
              type="button"
              aria-pressed={type === rankingType}
              disabled={pending && type !== rankingType}
              onClick={() => onTypeChange(type)}
              className={cn(
                "h-8 rounded-lg px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                type === rankingType ? "bg-primary/10 text-primary dark:bg-primary/15" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {DASHBOARD_RANKING_LABELS[type]}
            </button>
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="mt-4 flex h-2.5 gap-[3px]">
        {levelTotal
          ? counts.map((count, level) => count ? <div key={level} className="min-w-1 rounded-[3px]" style={{ flexGrow: count, backgroundColor: levelColor[level] }} /> : null)
          : <div className="flex-1 rounded-[3px] bg-muted" />}
      </div>
      <ul className="mt-4 grid grid-cols-3 gap-x-4 gap-y-3 sm:grid-cols-6">
        {counts.map((count, level) => (
          <li key={level} className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground">
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: levelColor[level] }} />
              Lv.{level}
              {/* SQL 탭에서도 자리는 남겨 두어 탭을 바꿀 때 글자가 밀리지 않게 한다 */}
              <span aria-hidden={!showTierRange || undefined} className={cn("text-[11px]", !showTierRange && "invisible")}>{bojTierRangeLabel(level)}</span>
            </p>
            <p className={cn("mt-1 text-lg font-semibold tabular-nums", !count && "text-muted-foreground")}>{formatScore(count)}<span className="ml-0.5 text-xs font-normal text-muted-foreground">문제</span></p>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function DashboardRankings({ initialResult, viewerId, viewerName, contributions, friendIds, summary, children }: {
  initialResult: DashboardResult<DashboardRankingPage>
  viewerId: string
  viewerName: string
  contributions: ContributionDay[]
  friendIds: string[] | null
  summary: DashboardSummaryFigures | null
  children: ReactNode
}) {
  const [data, setData] = useState(initialResult.ok ? initialResult.data : null)
  const [error, setError] = useState(initialResult.ok ? null : initialResult.message)
  const [rankingType, setRankingType] = useState<DashboardRankingType>("algorithm")
  const [pending, run] = useActionTransition()

  function loadPage(page: number, nextType = rankingType) {
    run(async () => {
      setError(null)
      try {
        const result = await loadDashboardRanking(page, nextType)
        if (!result.ok) {
          setError(result.message)
          return
        }
        setData(result.data)
        setRankingType(nextType)
      } catch {
        setError("랭킹을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.")
      }
    })
  }

  // 새 풀이가 들어오면(탭으로 돌아올 때 서버가 새 합계를 보냄) 보던 유형과 페이지 그대로 랭킹을 다시 받는다.
  // 컴포넌트를 새로 만들지 않으므로 알고리즘/SQL 선택과 숫자 움직임이 그대로 남는다.
  const seenTotalRef = useRef(summary?.totalSolved)
  const reload = useEffectEvent(() => { if (data) loadPage(data.page, rankingType) })
  useEffect(() => {
    if (seenTotalRef.current === summary?.totalSolved) return
    seenTotalRef.current = summary?.totalSolved
    reload()
  }, [summary?.totalSolved])

  return (
    <>
      <DashboardHero name={viewerName} contributions={contributions} ranking={data?.viewer ?? null} unavailable={!data} summary={summary} rankingType={rankingType} />
      {data && (
        <LevelBreakdown
          ranking={data.viewer}
          rankingType={rankingType}
          pending={pending}
          onTypeChange={(nextType) => { if (!pending && nextType !== rankingType) loadPage(1, nextType) }}
        />
      )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <LeaderboardCard data={data} error={error} pending={pending} rankingType={rankingType} viewerId={viewerId} friendIds={friendIds} loadPage={loadPage} />
        {children}
      </div>
    </>
  )
}

function LeaderboardCard({ data, error, pending, rankingType, viewerId, friendIds, loadPage }: {
  data: DashboardRankingPage | null
  error: string | null
  pending: boolean
  rankingType: DashboardRankingType
  viewerId: string
  friendIds: string[] | null
  loadPage: (page: number, rankingType?: DashboardRankingType) => void
}) {
  const entries = data?.entries || []
  const page = data?.page ?? 1
  const myPage = data?.viewer?.rankingPosition ? Math.ceil(data.viewer.rankingPosition / DASHBOARD_PAGE_SIZE) : null
  const focusViewerRef = useRef(false)
  useEffect(() => {
    if (pending || !focusViewerRef.current) return
    focusViewerRef.current = false
    document.querySelector<HTMLElement>("[data-ranking-viewer] button")?.focus()
  }, [pending, page])
  const pageTurn = usePageTurn(rankingType, page)

  return (
    <Card className="h-full min-w-0" aria-busy={pending}>
      <CardHeader>
        <CardTitle>{DASHBOARD_RANKING_LABELS[rankingType]} 랭킹</CardTitle>
        {pending ? (
          <CardAction><LoaderCircle className="size-4 animate-spin text-muted-foreground" aria-label="랭킹 불러오는 중" /></CardAction>
        ) : myPage && myPage !== page ? (
          // 내 순위가 지금 페이지에 없으면 한 번에 그 페이지로 간다.
          <CardAction><Button type="button" variant="ghost" size="xs" onClick={() => { focusViewerRef.current = true; loadPage(myPage) }}>내 순위로</Button></CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
            {/* 한 페이지 10명 높이를 항상 확보해 마지막 페이지에서도 카드 높이가 줄지 않게 한다. 행 3.5rem + 간격 0.25rem */}
            {/* 바깥은 다시 받는 동안 흐림, 안쪽은 페이지가 바뀔 때만 다시 그려 넘긴 방향에서 들어온다. */}
            <div className={cn(pending && "list-stale")}>
              <div key={`${rankingType}-${page}`} className={cn("flex min-h-[calc(10*3.5rem+9*0.25rem)] flex-1 flex-col gap-1", pageTurn)}>
                {entries.length ? entries.map((entry) => {
                  const isViewer = entry.userId === viewerId
                  return (
                    <motion.div key={entry.userId} data-ranking-viewer={isViewer || undefined} layout="position" transition={{ duration: DURATION.move, ease: EASE }}>
                      <MemberProfileDialog
                        profile={{
                          id: entry.userId,
                          name: entry.nickname || entry.handle,
                          handle: entry.handle,
                          bio: entry.bio,
                          avatarUrl: entry.avatarUrl,
                        }}
                        badgeLabel={<MetaList items={[isViewer && "나", `${DASHBOARD_RANKING_LABELS[rankingType]} ${formatScore(entry.rankingPosition)}위`]} />}
                        ranking={entry}
                        rankingType={rankingType}
                        relation={isViewer || !friendIds ? undefined : friendIds.includes(entry.userId) ? "friend" : "other"}
                        triggerClassName={cn(
                          "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left outline-none transition-colors hover:bg-muted/65 focus-visible:ring-2 focus-visible:ring-ring",
                          isViewer && "bg-muted/75",
                        )}
                      >
                        <div className="flex size-9 shrink-0 items-center justify-center tabular-nums">
                          {isPodiumRank(entry.rankingPosition)
                            ? <PodiumHoloBadge rank={entry.rankingPosition} />
                            : <span className="text-xs text-muted-foreground">{entry.rankingPosition}<span className="sr-only">위</span></span>}
                        </div>
                        <UserAvatar name={entry.nickname || entry.handle} imageUrl={entry.avatarUrl} className="size-9" />
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <p className="truncate text-sm font-medium">{entry.nickname || entry.handle}</p>
                            {isViewer && <span className="shrink-0 text-[11px] text-muted-foreground">나</span>}
                          </div>
                          {entry.bio && <p className="truncate text-[11px] text-muted-foreground">{entry.bio}</p>}
                        </div>
                        <p className="shrink-0 text-sm font-medium tabular-nums">{formatScore(entry.rankingScore)}<span className="ml-0.5 text-[11px] font-normal text-muted-foreground">점</span></p>
                      </MemberProfileDialog>
                    </motion.div>
                  )
                }) : data ? (
                  <div className="flex min-h-64 flex-col items-center justify-center rounded-xl bg-muted/45 px-6 text-center">
                    <p className="text-sm font-medium">아직 집계된 랭킹이 없어요.</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">첫 풀이가 기록되면 랭킹이 시작돼요.</p>
                  </div>
                ) : null}
            </div>
            </div>
            {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
            {!data && <Button type="button" variant="outline" className="mt-3 self-center" disabled={pending} aria-busy={pending} onClick={() => loadPage(1)}>다시 시도</Button>}
            {data && <DashboardPagination page={data.page} totalCount={data.totalCount} pending={pending} label={`${DASHBOARD_RANKING_LABELS[rankingType]} 랭킹`} onPageChange={loadPage} />}
      </CardContent>
    </Card>
  )
}
