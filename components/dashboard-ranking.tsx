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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"
import { DURATION, EASE, usePageTurn } from "@/lib/motion"
import { DASHBOARD_RANKING_LABELS, dashboardRankingType, isPodiumRank, type DashboardRankingType, type DashboardRankingPage, type DashboardResult, type ViewerRanking } from "@/lib/dashboard"
import { useActionTransition } from "@/lib/use-pending-action"

const donutStroke = [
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

// 알고리즘 분포는 백준 풀이도 환산 Lv 칸에 들어가므로 칸마다 백준 티어 범위를 함께 적는다.
function DifficultyDonutChart({ counts, showTierRange }: { counts: ViewerRanking["levelSolved"]; showTierRange: boolean }) {
  const total = counts.reduce((sum, count) => sum + count, 0)
  // 조각 사이 간격. 조각이 하나뿐이면 끊김 없이 닫힌 링으로 그린다.
  const gap = counts.filter(Boolean).length > 1 ? 1.2 : 0

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-5">
      <div className="relative size-32 shrink-0">
        <svg
          viewBox="0 0 120 120"
          className="size-full"
          role="img"
          aria-label={`단계별 풀이 분포, 총 ${total}문제`}
        >
          <title>단계별 풀이 분포</title>
          <desc>Lv.0부터 Lv.5까지 해결한 문제 수의 비율</desc>
          {total === 0 && <circle cx="60" cy="60" r="50" fill="none" stroke="var(--muted)" strokeWidth="8" />}
          {counts.map((count, level) => {
            if (!count) return null
            const percentage = count / total * 100
            const dashOffset = -counts.slice(0, level).reduce((sum, n) => sum + n, 0) / total * 100
            const dash = Math.max(percentage - gap, 0.5)

            return (
              <circle
                key={level}
                cx="60"
                cy="60"
                r="50"
                pathLength="100"
                fill="none"
                stroke={donutStroke[level]}
                strokeWidth="8"
                strokeDasharray={`${dash} ${100 - dash}`}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 60 60)"
              />
            )
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <p className="text-2xl font-semibold"><AnimatedNumber value={total} /></p>
          <p className="text-[11px] text-muted-foreground">문제</p>
        </div>
      </div>
      <div className="grid grid-cols-[repeat(2,8.5rem)] gap-x-6 gap-y-3">
        {counts.map((count, level) => (
          <div key={level} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: donutStroke[level] }} />
              <span className="leading-tight">
                Lv.{level}
                {/* SQL 탭에서도 자리는 남겨 두어, 탭을 바꿀 때 카드 높이가 바뀌어 누른 탭이 움직이지 않게 한다. */}
                <span aria-hidden={!showTierRange || undefined} className={cn("block text-[10px] text-muted-foreground/75", !showTierRange && "invisible")}>{bojTierRangeLabel(level)}</span>
              </span>
            </span>
            <p className={cn("font-medium tabular-nums", !count && "text-muted-foreground")}>{formatScore(count)}<span className="ml-0.5 text-[11px] font-normal text-muted-foreground">문제</span></p>
          </div>
        ))}
      </div>
    </div>
  )
}

type DashboardSummaryFigures = { totalSolved: number; currentStreak: number }

function Figure({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-2 text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-semibold tracking-tight">{children}</p>
    </div>
  )
}

function Unit({ children }: { children: ReactNode }) {
  return <span className="ml-1 text-xs font-normal tracking-normal text-muted-foreground">{children}</span>
}

// 숫자 네 개와 단계별 풀이 도넛 하나. 색은 도넛과 상위권 잔디 점에만 쓴다.
function RankingSummaryCard({ ranking, summary, rankingType }: { ranking: ViewerRanking | null; summary: DashboardSummaryFigures | null; rankingType: DashboardRankingType }) {
  const label = DASHBOARD_RANKING_LABELS[rankingType]
  const podiumRank = isPodiumRank(ranking?.rankingPosition) ? ranking!.rankingPosition : null

  return (
    <Card>
      <CardHeader>
        <CardTitle>나의 기록</CardTitle>
        <CardAction>
          <RankingFormulaHelp />
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <div className="grid grid-cols-2 gap-x-6 gap-y-6">
          {/* 1~3위는 순위 칸만 홀로그램 카드로 바뀐다 */}
          {podiumRank ? (
            <PodiumHoloCard rank={podiumRank} label={`${label} 순위`}>
              <span className="holo-text text-5xl leading-none font-extrabold">{podiumRank}</span>
              <span className="text-sm text-muted-foreground">위</span>
            </PodiumHoloCard>
          ) : (
            <Figure label={`${label} 순위`}>
              {ranking?.rankingPosition
                ? <><AnimatedNumber value={ranking.rankingPosition} /><Unit>위</Unit></>
                : <span className="text-muted-foreground">집계 전</span>}
            </Figure>
          )}
          <Figure label={`${label} 점수`}>
            {ranking ? <><AnimatedNumber value={ranking.rankingScore} /><Unit>점</Unit></> : "—"}
          </Figure>
          <Figure label="총 푼 문제">
            {summary ? <><AnimatedNumber value={summary.totalSolved} /><Unit>문제</Unit></> : "—"}
          </Figure>
          <Figure label="연속 스트릭">
            {summary ? <><AnimatedNumber value={summary.currentStreak} /><Unit>일</Unit></> : "—"}
          </Figure>
        </div>

        {ranking && (
          <div className="flex min-w-0 flex-col gap-4 border-t pt-6 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm font-medium">{label} 단계별 풀이</p>
              {ranking.unknownSolved > 0 && <span className="text-[11px] text-muted-foreground">난이도 미확인 {ranking.unknownSolved}문제</span>}
            </div>
            <DifficultyDonutChart counts={ranking.levelSolved} showTierRange={rankingType === "algorithm"} />
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function DashboardRankings({ initialResult, viewerId, friendIds, summary, children }: {
  initialResult: DashboardResult<DashboardRankingPage>
  viewerId: string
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
      <RankingSummaryCard ranking={data?.viewer ?? null} summary={summary} rankingType={rankingType} />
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
