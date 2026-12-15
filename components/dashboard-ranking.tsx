"use client"

import { MetaList } from "@/components/meta-list"
import { useState, type ReactNode } from "react"
import { motion } from "motion/react"
import { LoaderCircle, Trophy } from "lucide-react"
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
import { ContributionGraph, type ContributionDay } from "@/components/contribution-graph"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"
import { DURATION, EASE, usePageTurn } from "@/lib/motion"
import { DASHBOARD_RANKING_LABELS, dashboardRankingType, isPodiumRank, type DashboardRankingType, type DashboardRankingPage, type DashboardResult, type ViewerRanking } from "@/lib/dashboard"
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
function greeting(name: string, streak: number | null, todayCount: number) {
  const who = name ? `${name}님, ` : ""
  if (todayCount > 0 && streak && streak >= 2) return `${who}${streak}일째 이어서 풀고 있어요`
  if (todayCount > 0) return `${who}오늘 ${todayCount}문제 풀었어요`
  if (streak) return `${who}오늘 풀면 ${streak + 1}일째예요`
  return `${who}오늘은 아직 푼 문제가 없어요`
}

function HeroStat({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-hero-foreground/80">{label}</p>
      <p className="mt-1.5 flex h-10 items-baseline text-4xl leading-10 font-bold tracking-[-0.03em]">{children}</p>
    </div>
  )
}

function HeroUnit({ children }: { children: ReactNode }) {
  return <span className="ml-1 text-sm font-medium tracking-normal text-hero-foreground/80">{children}</span>
}

// 대시보드 첫 판: 인사, 숫자 넷, 최근 16주 잔디. 화면에서 색이 가장 넓게 쓰이는 곳은 여기 하나다.
function DashboardHero({ name, contributions, ranking, summary, rankingType }: {
  name: string
  contributions: ContributionDay[]
  ranking: ViewerRanking | null
  summary: DashboardSummaryFigures | null
  rankingType: DashboardRankingType
}) {
  const label = DASHBOARD_RANKING_LABELS[rankingType]
  const podiumRank = isPodiumRank(ranking?.rankingPosition) ? ranking!.rankingPosition : null
  const todayCount = contributions.at(-1)?.problems.length ?? 0

  return (
    <section aria-labelledby="dashboard-greeting" className="on-hero grid gap-8 rounded-xl bg-hero p-6 text-hero-foreground lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:p-8">
      <div className="min-w-0">
        <div className="flex items-start justify-between gap-3">
          <h1 id="dashboard-greeting" className="text-[15px] font-medium text-hero-foreground/90">{greeting(name, summary?.currentStreak ?? null, todayCount)}</h1>
          <RankingFormulaHelp className="text-hero-foreground/80 hover:bg-white/15 hover:text-hero-foreground data-popup-open:bg-white/15 data-popup-open:text-hero-foreground" />
        </div>
        <div className="mt-7 grid grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-4">
          {/* 1~3위는 순위 칸만 홀로그램 카드로 바뀐다 */}
          {podiumRank ? (
            <PodiumHoloCard label={`${label} 순위`}>
              <span className="text-4xl leading-none font-extrabold text-foreground">{podiumRank}</span>
              <span className="text-sm text-muted-foreground">위</span>
            </PodiumHoloCard>
          ) : (
            <HeroStat label={`${label} 순위`}>
              {ranking?.rankingPosition
                ? <><AnimatedNumber value={ranking.rankingPosition} /><HeroUnit>위</HeroUnit></>
                : <span className="text-2xl font-semibold text-hero-foreground/80">집계 전</span>}
            </HeroStat>
          )}
          <HeroStat label={`${label} 점수`}>
            {ranking ? <><AnimatedNumber value={ranking.rankingScore} /><HeroUnit>점</HeroUnit></> : "—"}
          </HeroStat>
          <HeroStat label="총 푼 문제">
            {summary ? <><AnimatedNumber value={summary.totalSolved} /><HeroUnit>문제</HeroUnit></> : "—"}
          </HeroStat>
          <HeroStat label="연속 스트릭">
            {summary ? <><AnimatedNumber value={summary.currentStreak} /><HeroUnit>일</HeroUnit></> : "—"}
          </HeroStat>
        </div>
      </div>
      {contributions.length > 0 && (
        <div className="w-fit max-w-full lg:justify-self-end">
          <ContributionGraph data={contributions} labels={false} />
          <p className="mt-2 flex justify-between text-[11px] text-hero-foreground/80"><span>16주 전</span><span>오늘</span></p>
        </div>
      )}
    </section>
  )
}

// 단계별 풀이를 한 줄 막대로. 알고리즘은 백준 풀이도 환산 Lv 칸에 들어가므로 칸마다 백준 티어 범위를 함께 적는다.
function LevelBreakdown({ ranking, rankingType }: { ranking: ViewerRanking; rankingType: DashboardRankingType }) {
  const counts = ranking.levelSolved
  const total = counts.reduce((sum, count) => sum + count, 0)
  const showTierRange = rankingType === "algorithm"

  return (
    <section aria-labelledby="level-breakdown-title" className="panel p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="level-breakdown-title" className="text-sm font-semibold">{DASHBOARD_RANKING_LABELS[rankingType]} 단계별 풀이</h2>
        <p className="text-xs text-muted-foreground"><MetaList items={[ranking.unknownSolved > 0 && `난이도 미확인 ${ranking.unknownSolved}문제`, `총 ${formatScore(total)}문제`]} /></p>
      </div>
      <div aria-hidden="true" className="mt-4 flex h-2.5 gap-[3px]">
        {total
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

  return (
    <>
      <DashboardHero name={viewerName} contributions={contributions} ranking={data?.viewer ?? null} summary={summary} rankingType={rankingType} />
      {data?.viewer && <LevelBreakdown ranking={data.viewer} rankingType={rankingType} />}
      <div className="grid gap-6 lg:grid-cols-2">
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
  const pageTurn = usePageTurn(rankingType, page)

  return (
    <Card className="h-full min-w-0" aria-busy={pending}>
      <CardHeader>
        <CardTitle>랭킹</CardTitle>
        {pending && <CardAction><LoaderCircle className="size-4 animate-spin text-muted-foreground" aria-label="랭킹 불러오는 중" /></CardAction>}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        <Tabs value={rankingType} onValueChange={(value) => {
          const nextType = dashboardRankingType(value)
          if (!pending && nextType !== rankingType) loadPage(1, nextType)
        }}>
          <TabsList aria-label="랭킹 유형" className="mb-3 w-full">
            <TabsTrigger value="algorithm" disabled={pending && rankingType !== "algorithm"}>알고리즘</TabsTrigger>
            <TabsTrigger value="sql" disabled={pending && rankingType !== "sql"}>SQL</TabsTrigger>
          </TabsList>
          <TabsContent value={rankingType}>
            {/* 한 페이지 10명 높이를 항상 확보해 마지막 페이지에서도 카드 높이가 줄지 않게 한다. 행 3.5rem + 간격 0.25rem */}
            {/* 바깥은 다시 받는 동안 흐림, 안쪽은 페이지가 바뀔 때만 다시 그려 넘긴 방향에서 들어온다. */}
            <div className={cn(pending && "list-stale")}>
              <div key={`${rankingType}-${page}`} className={cn("flex min-h-[calc(10*3.5rem+9*0.25rem)] flex-1 flex-col gap-1", pageTurn)}>
                {entries.length ? entries.map((entry) => {
                  const isViewer = entry.userId === viewerId
                  return (
                    <motion.div key={entry.userId} layout="position" transition={{ duration: DURATION.move, ease: EASE }}>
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
                    <Trophy className="mb-3 size-8 text-muted-foreground/55" />
                    <p className="text-sm font-medium">아직 집계된 랭킹이 없어요.</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">첫 풀이가 기록되면 랭킹이 시작돼요.</p>
                  </div>
                ) : null}
            </div>
            </div>
            {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
            {!data && <Button type="button" variant="outline" className="mt-3 self-center" disabled={pending} aria-busy={pending} onClick={() => loadPage(1)}>다시 시도</Button>}
            {data && <DashboardPagination page={data.page} totalCount={data.totalCount} pending={pending} label={`${DASHBOARD_RANKING_LABELS[rankingType]} 랭킹`} onPageChange={loadPage} />}
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  )
}
