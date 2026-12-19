"use client"

import { MetaList } from "@/components/meta-list"
import { useMemo, useState } from "react"
import { ExternalLink, NotebookPen, Search } from "lucide-react"
import { ProblemDifficultyBadge } from "@/components/difficulty-badge"
import { ProblemReviewButton } from "@/components/problem-review-button"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { filterBookmarkedProblems, type SolvedProblemNote } from "@/lib/problem-memo"
import { PLATFORM_LABELS, problemKey, type ProblemRef } from "@/lib/problem-platform"
import { formatDate } from "@/lib/date-format"

export function ProblemBookmarks({ problems, pendingKeys, onToggle, onOpenMemo }: {
  problems: SolvedProblemNote[]
  pendingKeys: ReadonlySet<string>
  onToggle: (problem: ProblemRef, needsReview: boolean) => void
  onOpenMemo: (noteId: string) => void
}) {
  const [search, setSearch] = useState("")
  const bookmarks = useMemo(() => filterBookmarkedProblems(problems, search), [problems, search])

  return (
    <Card>
      <CardHeader>
        <div className="relative w-full sm:max-w-sm">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="북마크 검색" placeholder="문제명, 알고리즘 검색" className="pl-8" />
        </div>
      </CardHeader>
      <CardContent>
        {bookmarks.length ? (
          <ul className="divide-y divide-border/60">
            {bookmarks.map((problem) => (
              <li key={problem.id} className="flex min-w-0 items-center gap-2 py-3 first:pt-0 last:pb-0 sm:gap-3">
                <ProblemReviewButton compact title={problem.title} needsReview={problem.needsReview} pending={pendingKeys.has(problemKey(problem))} onClick={() => onToggle(problem, problem.needsReview)} />
                <a href={problem.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 rounded-lg py-1 outline-none transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-sm font-medium">{problem.title}</span>
                    <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <ProblemDifficultyBadge difficulty={problem.difficulty} platform={problem.platform} tier={problem.tier} />
                    <Badge variant="outline">{PLATFORM_LABELS[problem.platform]}</Badge>
                    <Badge variant="outline">{problem.problemType === "sql" ? "SQL" : "알고리즘"}</Badge>
                    <span className="text-xs text-muted-foreground"><MetaList items={[problem.language, formatDate(problem.acceptedAt)]} /></span>
                  </span>
                  <span className="sr-only">새 탭에서 문제 열기</span>
                </a>
                <Button type="button" variant="ghost" size="sm" aria-label={`${problem.title}: 문제 메모 열기`} onClick={() => onOpenMemo(problem.id)}>
                  <NotebookPen />메모
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="py-12 text-center">
            <p className="text-sm font-medium">{search.trim() ? "검색 결과가 없어요." : "아직 북마크한 문제가 없어요."}</p>
            {!search.trim() && <p className="mt-1 text-xs text-muted-foreground">풀이 기록이나 문제 메모에서 북마크 아이콘을 누르면 여기에 모여요.</p>}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
