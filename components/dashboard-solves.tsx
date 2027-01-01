"use client"

import { MetaList } from "@/components/meta-list"
import { ExternalLink, NotebookPen } from "lucide-react"
import Link from "next/link"
import { loadDashboardSolves } from "@/app/dashboard-actions"
import { DashboardPagination } from "@/components/dashboard-pagination"
import { ProblemDifficultyBadge } from "@/components/difficulty-badge"
import { ProblemReviewButton } from "@/components/problem-review-button"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { DashboardResult, DashboardSolvesPage } from "@/lib/dashboard"
import { useDashboardPage } from "@/lib/use-dashboard-page"
import { PLATFORM_LABELS, problemKey } from "@/lib/problem-platform"
import { useProblemReview } from "@/lib/use-problem-review"
import { usePageTurn } from "@/lib/motion"
import { cn } from "@/lib/utils"
import { formatDate } from "@/lib/date-format"

export function DashboardSolvesCard({ initialResult }: { initialResult: DashboardResult<DashboardSolvesPage> }) {
  const { data, setData, error, pending, loadPage } = useDashboardPage(initialResult, loadDashboardSolves)
  const reviews = useProblemReview((problem, needsReview) => {
    setData((current) => current ? {
      ...current,
      entries: current.entries.map((solve) => solve.platform === problem.platform && solve.problem_id === problem.problemId ? { ...solve, needsReview } : solve),
    } : current)
  })
  // 북마크 저장은 그 버튼만 돌게 하고 페이지 넘김은 막지 않는다. 화면 낭독기용 aria-busy에만 함께 반영한다.
  const busy = pending || reviews.pendingKeys.size > 0
  const page = data?.page ?? 1
  const pageTurn = usePageTurn("solves", page)

  return (
    <Card className="h-full min-w-0" aria-busy={busy}>
      <CardHeader>
        <CardTitle>풀이 기록</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        {/* 한 페이지 10개 높이를 항상 확보한다. 행 3.5rem + 간격 0.375rem */}
        {/* 바깥은 다시 받는 동안 흐림, 안쪽은 페이지가 바뀔 때만 다시 그려 넘긴 방향에서 들어온다. */}
        <div className={cn("flex flex-1 flex-col", pending && "list-stale")}>
          <div key={page} className={cn("flex min-h-[calc(10*3.5rem+9*0.375rem)] flex-1 flex-col gap-1.5", pageTurn)}>
            {data?.entries.map((solve) => {
              const problem = { platform: solve.platform, problemId: solve.problem_id }
              return (
              <div key={solve.id} className="flex min-w-0 items-center gap-1">
                <ProblemReviewButton
                  compact
                  title={solve.title || `문제 ${solve.problem_id}`}
                  needsReview={solve.needsReview}
                  pending={reviews.pendingKeys.has(problemKey(problem))}
                  disabled={pending}
                  onClick={() => reviews.toggle(problem, solve.needsReview)}
                />
                <a href={solve.url} target="_blank" rel="noreferrer" className="block min-w-0 flex-1 rounded-lg px-3 py-2.5 transition-colors hover:bg-muted/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <div className="flex min-w-0 items-center gap-2">
                    <p className="min-w-0 flex-1 truncate text-sm font-medium">{solve.title || `문제 ${solve.problem_id}`}</p>
                    <ProblemDifficultyBadge difficulty={solve.difficulty} platform={solve.platform} tier={solve.tier} />
                    <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </div>
                  <p className="text-xs text-muted-foreground"><MetaList items={[PLATFORM_LABELS[solve.platform], solve.problem_type === "sql" ? "SQL" : "알고리즘", solve.language, formatDate(solve.accepted_at)]} /></p>
                  <span className="sr-only">새 탭에서 문제 열기</span>
                </a>
                <Link
                  // 줄마다 미리 받으면 요청 열 개가 위 메뉴의 미리 받기를 뒤로 밀어낸다.
                  prefetch={false}
                  href={`/notes?problem=${encodeURIComponent(problemKey(problem))}`}
                  aria-label={`${solve.title || `문제 ${solve.problem_id}`} 메모 열기`}
                  title="메모 열기"
                  className={buttonVariants({ variant: "ghost", size: "icon-sm", className: "shrink-0" })}
                >
                  <NotebookPen />
                </Link>
              </div>
              )
            })}
            {data && !data.entries.length && (
              <div className="flex flex-col items-center gap-3 py-8 text-center text-sm text-muted-foreground">
                <p>아직 수집된 풀이가 없어요. 확장 프로그램을 연결하고 문제를 풀면 여기에 쌓여요.</p>
                <Button render={<Link href="/programmers" />} nativeButton={false} variant="outline" size="sm">연동 방법 보기</Button>
              </div>
            )}
        </div>
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
        {!data && <Button type="button" variant="outline" className="mt-3 self-center" disabled={pending} aria-busy={pending} onClick={() => loadPage(1)}>다시 시도</Button>}
        {data && <DashboardPagination page={data.page} totalCount={data.totalCount} pending={pending} label="풀이 기록" onPageChange={loadPage} />}
      </CardContent>
    </Card>
  )
}
