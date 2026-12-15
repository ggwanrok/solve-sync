"use client"

import { MetaList } from "@/components/meta-list"
import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import {
  ArrowLeft,
  Bookmark,
  Check,
  ExternalLink,
  Loader2,
  NotebookPen,
  Search,
} from "lucide-react"
import { toast } from "sonner"
import { confirmLeave, setLeaveWarning } from "@/lib/leave-guard"
import { usePendingActions } from "@/lib/use-pending-action"
import { saveProblemMemo } from "@/app/actions"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ProblemDifficultyBadge } from "@/components/difficulty-badge"
import { SolutionCodeEditor } from "@/components/solution-code-editor"
import { ProblemReviewButton } from "@/components/problem-review-button"
import { ProblemBookmarks } from "@/components/problem-bookmarks"
import { PLATFORM_LABELS, problemKey } from "@/lib/problem-platform"
import { useProblemReview } from "@/lib/use-problem-review"
import {
  EMPTY_PROBLEM_MEMO,
  PROBLEM_MEMO_APPROACH_LIMIT,
  PROBLEM_MEMO_CODE_LIMIT,
  PROBLEM_MEMO_DIFFICULTY_REASON_LIMIT,
  PROBLEM_MEMO_LEARNINGS_LIMIT,
  PROBLEM_MEMO_TAGS_LIMIT,
  filterProblemNotes,
  type MemoFilter,
  type ProblemMemoFields,
  type SolvedProblemNote,
} from "@/lib/problem-memo"
import { cn } from "@/lib/utils"
import { formatDate } from "@/lib/date-format"

const fieldDescriptions: Array<{
  key: Exclude<keyof ProblemMemoFields, "algorithmTags">
  label: string
  placeholder: string
  rows: number
  maxLength: number
  code?: boolean
}> = [
  { key: "approach", label: "접근 방법", placeholder: "문제를 보고 떠올린 핵심 아이디어와 풀이 순서를 적어보세요.", rows: 4, maxLength: PROBLEM_MEMO_APPROACH_LIMIT },
  { key: "solutionCode", label: "해결 코드", placeholder: "최종 해결 코드를 붙여 넣어보세요.", rows: 10, maxLength: PROBLEM_MEMO_CODE_LIMIT, code: true },
  { key: "difficultyReason", label: "틀리거나 시간이 오래 걸린 이유", placeholder: "막혔던 지점, 잘못 생각한 부분과 오래 걸린 이유를 적어보세요.", rows: 4, maxLength: PROBLEM_MEMO_DIFFICULTY_REASON_LIMIT },
  { key: "learnings", label: "배운 점", placeholder: "이 문제를 통해 새로 알게 된 점이나 다음에 기억할 내용을 적어보세요.", rows: 4, maxLength: PROBLEM_MEMO_LEARNINGS_LIMIT },
]

function initialDraft(problem: SolvedProblemNote): ProblemMemoFields {
  if (!problem.memo) return { ...EMPTY_PROBLEM_MEMO }
  const { updatedAt: _updatedAt, ...fields } = problem.memo
  return fields
}


export function ProblemWorkspace({ initialProblems, initialProblemKey }: { initialProblems: SolvedProblemNote[]; initialProblemKey?: string }) {
  const linkedProblemId = initialProblemKey ? initialProblems.find((problem) => problemKey(problem) === initialProblemKey)?.id : undefined
  const [tab, setTab] = useState<"notes" | "bookmarks">("notes")
  const [problems, setProblems] = useState(initialProblems)
  const [selectedId, setSelectedId] = useState(() => linkedProblemId || filterProblemNotes(initialProblems, "all", "")[0]?.id || "")
  const [search, setSearch] = useState("")
  const [filter, setFilter] = useState<MemoFilter>("all")
  const [drafts, setDrafts] = useState<Record<string, ProblemMemoFields>>(() => Object.fromEntries(
    initialProblems.map((problem) => [problem.id, initialDraft(problem)]),
  ))
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(new Set())
  const saves = usePendingActions()
  const reviews = useProblemReview((target, needsReview) => {
    setProblems((current) => current.map((problem) => problem.platform === target.platform && problem.problemId === target.problemId ? { ...problem, needsReview } : problem))
  })
  const draftVersions = useRef<Record<string, number>>({})
  // 바로가기로 들어오면 휴대폰에서도 목록 대신 그 문제의 메모를 먼저 보여 준다.
  const [mobileEditorOpen, setMobileEditorOpen] = useState(Boolean(linkedProblemId))
  const editorHeadingRef = useRef<HTMLHeadingElement>(null)

  const [previousProblems, setPreviousProblems] = useState(initialProblems)
  if (previousProblems !== initialProblems) {
    const currentById = new Map(problems.map((problem) => [problem.id, problem]))
    const refreshed = initialProblems.map((problem) => {
      const current = currentById.get(problem.id)
      return current?.memo && (!problem.memo || current.memo.updatedAt > problem.memo.updatedAt)
        ? { ...problem, memo: current.memo }
        : problem
    })
    setPreviousProblems(initialProblems)
    setProblems(refreshed)
    setDrafts((current) => Object.fromEntries(refreshed.map((problem) => [
      problem.id,
      (dirtyIds.has(problem.id) || saves.keys.has(problem.id)) && current[problem.id]
        ? current[problem.id]
        : initialDraft(problem),
    ])))
  }

  // 저장하지 않은 메모가 있으면 새로고침, 창 닫기(beforeunload), 앱 안 링크와 알림 이동을 한 번 확인한다.
  const hasUnsaved = dirtyIds.size > 0
  useEffect(() => {
    if (!hasUnsaved) return
    function warnUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ""
    }
    function confirmLinkLeave(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null
      if (!link || link.target === "_blank") return
      const url = new URL(link.href, window.location.href)
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return
      if (confirmLeave()) return
      event.preventDefault()
      event.stopPropagation()
    }
    setLeaveWarning("저장하지 않은 메모가 있어요. 이동하면 사라져요. 이동할까요?")
    window.addEventListener("beforeunload", warnUnload)
    document.addEventListener("click", confirmLinkLeave, true)
    return () => {
      setLeaveWarning(null)
      window.removeEventListener("beforeunload", warnUnload)
      document.removeEventListener("click", confirmLinkLeave, true)
    }
  }, [hasUnsaved])

  const selected = problems.find((problem) => problem.id === selectedId) || problems[0] || null
  const draft = selected ? drafts[selected.id] || initialDraft(selected) : null
  const filteredProblems = useMemo(() => filterProblemNotes(problems, filter, search), [filter, problems, search])

  function updateDraft<K extends keyof ProblemMemoFields>(key: K, value: ProblemMemoFields[K]) {
    if (!selected) return
    draftVersions.current[selected.id] = (draftVersions.current[selected.id] || 0) + 1
    const next = { ...(drafts[selected.id] || initialDraft(selected)), [key]: value }
    // 저장된 내용으로 되돌리면 "저장하지 않은 메모"에서 뺀다. 저장 버튼도 다시 꺼진다.
    const saved = initialDraft(selected)
    const unchanged = (Object.keys(saved) as (keyof ProblemMemoFields)[]).every((field) => next[field] === saved[field])
    setDrafts((current) => ({ ...current, [selected.id]: next }))
    setDirtyIds((current) => {
      const ids = new Set(current)
      if (unchanged) ids.delete(selected.id)
      else ids.add(selected.id)
      return ids
    })
  }

  function scrollToWorkspaceTop() {
    if (!window.matchMedia("(max-width: 767px)").matches) return
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
    window.scrollTo({ top: 0, behavior })
  }

  function selectProblem(problemId: string) {
    setSelectedId(problemId)
    setMobileEditorOpen(true)
    window.requestAnimationFrame(() => {
      scrollToWorkspaceTop()
      window.requestAnimationFrame(() => editorHeadingRef.current?.focus({ preventScroll: true }))
    })
  }

  function showProblemList() {
    setMobileEditorOpen(false)
    window.requestAnimationFrame(scrollToWorkspaceTop)
  }

  async function save() {
    if (!selected || !draft || !saves.start(selected.id)) return
    const savedVersion = draftVersions.current[selected.id] || 0
    try {
      const result = await saveProblemMemo({ platform: selected.platform, problemId: selected.problemId, ...draft })
      if (!result.ok) {
        toast.error(result.message)
        return
      }

      const memo = { ...draft, updatedAt: result.updatedAt }
      setProblems((current) => current.map((problem) => problem.id === selected.id ? { ...problem, memo } : problem))
      const hasNewEdits = (draftVersions.current[selected.id] || 0) !== savedVersion
      setDirtyIds((current) => {
        const next = new Set(current)
        // 저장하는 동안 더 고쳤다면 그 내용은 아직 저장되지 않은 것이다.
        if (hasNewEdits) next.add(selected.id)
        else next.delete(selected.id)
        return next
      })
      toast.success("문제 메모를 저장했어요.")
    } catch {
      toast.error("메모를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.")
    } finally {
      saves.finish(selected.id)
    }
  }

  return (
    <div className="page-container-wide">
      <Tabs value={tab} onValueChange={(value) => {
        if (value === "notes" || value === "bookmarks") setTab(value)
      }} className="gap-5">
        <TabsList aria-label="문제 보기">
          <TabsTrigger value="notes"><NotebookPen />문제 메모</TabsTrigger>
          <TabsTrigger value="bookmarks"><Bookmark />북마크</TabsTrigger>
        </TabsList>
        <TabsContent value="notes" keepMounted>
          {!problems.length ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-4 py-14 text-center">
                <div className="flex size-14 items-center justify-center rounded-2xl bg-muted"><NotebookPen className="size-7 text-muted-foreground" /></div>
                <div><p className="font-semibold">아직 기록된 풀이가 없어요</p><p className="mt-1 text-sm text-muted-foreground">확장 프로그램을 연결하고 프로그래머스나 백준에서 문제를 맞히면 여기서 바로 메모할 수 있어요.</p></div>
                <Button render={<Link href="/programmers" />} nativeButton={false}>연동 방법 보기</Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid min-w-0 items-start gap-5 md:grid-cols-[16rem_minmax(0,1fr)]">
              <Card className={cn("min-w-0 md:sticky md:top-21", mobileEditorOpen && "hidden md:flex")}>
                <CardHeader className="border-b">
                  <CardTitle>풀이한 문제</CardTitle>
                  <CardDescription>메모할 문제를 선택하세요.</CardDescription>
                  <div className="relative mt-2">
                    <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="문제명, 알고리즘 검색" placeholder="문제명, 알고리즘 검색" className="pl-8" />
                  </div>
                  <div role="group" aria-label="문제 메모 필터" className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-muted/70 p-1">
                    {([['all', '전체'], ['written', '작성'], ['empty', '미작성']] as const).map(([value, label]) => (
                      <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)} className={cn("rounded-lg px-2 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", filter === value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>{label}</button>
                    ))}
                  </div>
                </CardHeader>
                <CardContent className="max-h-[calc(100vh-22rem)] min-h-40 overflow-auto px-2">
                  {filteredProblems.length ? (
                    <div className="flex flex-col gap-1">
                      {filteredProblems.map((problem) => (
                        <div key={problem.id} className={cn("flex min-w-0 items-center rounded-xl pr-1", selected?.id === problem.id && "bg-muted")}>
                          <button
                            type="button"
                            onClick={() => selectProblem(problem.id)}
                            className="group flex min-w-0 flex-1 items-center gap-2 rounded-xl px-2.5 py-3 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full", problem.memo ? "bg-card text-primary" : "bg-muted text-muted-foreground")}>{problem.memo ? <Check className="size-3.5" /> : <NotebookPen className="size-3.5" />}</span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium">{problem.title}</span>
                              <span className="mt-0.5 block truncate text-[11px] text-muted-foreground"><MetaList items={[PLATFORM_LABELS[problem.platform], problem.language || "언어 미확인", formatDate(problem.acceptedAt), dirtyIds.has(problem.id) && "저장 전"]} /></span>
                            </span>
                          </button>
                          <ProblemReviewButton compact title={problem.title} needsReview={problem.needsReview} pending={reviews.pendingKeys.has(problemKey(problem))} onClick={() => reviews.toggle(problem, problem.needsReview)} />
                        </div>
                      ))}
                    </div>
                  ) : <p className="py-10 text-center text-xs text-muted-foreground">조건에 맞는 문제가 없어요.</p>}
                </CardContent>
              </Card>

              {selected && draft && (
                <div className={cn("min-w-0 space-y-5 pb-20 md:pb-0", !mobileEditorOpen && "hidden md:block")}>
                  <div className="sticky top-16 z-20 -mx-4 flex min-w-0 items-center gap-2 border-y bg-background/95 px-4 py-3 backdrop-blur md:hidden">
                    <Button type="button" variant="ghost" size="sm" className="-ml-2" onClick={showProblemList}>
                      <ArrowLeft />문제 목록
                    </Button>
                    <span className="min-w-0 flex-1 truncate text-right text-xs font-medium text-muted-foreground">{selected.title}</span>
                    {dirtyIds.has(selected.id) && <Badge variant="secondary" className="shrink-0">저장 전</Badge>}
                  </div>

                  <section className="rounded-2xl bg-card p-5 shadow-sm ring-1 ring-foreground/[0.055] sm:p-6">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <ProblemDifficultyBadge difficulty={selected.difficulty} platform={selected.platform} tier={selected.tier} />
                          <Badge variant="outline">{PLATFORM_LABELS[selected.platform]}</Badge>
                          <Badge variant="outline">{selected.problemType === "sql" ? "SQL" : "알고리즘"}</Badge>
                          {selected.language && <Badge variant="outline">{selected.language}</Badge>}
                        </div>
                        <h2 ref={editorHeadingRef} tabIndex={-1} className="mt-3 text-xl font-semibold tracking-tight outline-none sm:text-2xl">{selected.title}</h2>
                        <p className="mt-1 text-xs text-muted-foreground"><MetaList items={[`${formatDate(selected.acceptedAt)} 해결`, `문제 #${selected.problemId}`]} /></p>
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-2">
                        <ProblemReviewButton title={selected.title} needsReview={selected.needsReview} pending={reviews.pendingKeys.has(problemKey(selected))} onClick={() => reviews.toggle(selected, selected.needsReview)} />
                        <Button render={<a href={selected.url} target="_blank" rel="noreferrer" />} nativeButton={false} variant="outline">문제 열기 <ExternalLink /></Button>
                      </div>
                    </div>
                  </section>

                  <Card>
                    <CardHeader className="border-b">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                          <CardTitle>풀이 기록</CardTitle>
                        </div>
                        {selected.memo && <Badge variant="outline">최근 수정 {formatDate(selected.memo.updatedAt)}</Badge>}
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-6">
                      <div>
                        <label htmlFor="algorithm-tags" className="text-sm font-semibold">알고리즘 테마</label>
                        <div className="mt-3 space-y-2">
                          <Input id="algorithm-tags" value={draft.algorithmTags} maxLength={PROBLEM_MEMO_TAGS_LIMIT} onChange={(event) => updateDraft("algorithmTags", event.target.value)} placeholder="예: 그리디, 정렬, 투 포인터" />
                          <p className="text-xs text-muted-foreground">쉼표로 구분하면 문제 검색에도 활용할 수 있어요.</p>
                        </div>
                      </div>

                      <div className="space-y-6">
                        {fieldDescriptions.map((field) => (
                          <div key={field.key} className="space-y-2 border-t pt-6">
                            <div className="flex items-center justify-between gap-2">
                              <label id={`memo-${field.key}-label`} htmlFor={field.code ? undefined : `memo-${field.key}`} className="text-sm font-semibold">{field.label}</label>
                              <span className="text-[10px] text-muted-foreground">{draft[field.key].length}/{field.maxLength}</span>
                            </div>
                            {field.code ? (
                              <SolutionCodeEditor
                                id={`memo-${field.key}`}
                                value={draft[field.key]}
                                language={selected.language}
                                maxLength={field.maxLength}
                                placeholder={field.placeholder}
                                ariaLabelledBy={`memo-${field.key}-label`}
                                onChange={(value) => updateDraft(field.key, value)}
                              />
                            ) : (
                              <textarea id={`memo-${field.key}`} rows={field.rows} value={draft[field.key]} maxLength={field.maxLength} onChange={(event) => updateDraft(field.key, event.target.value)} placeholder={field.placeholder} spellCheck className="w-full resize-y rounded-xl border border-transparent bg-muted/45 px-3.5 py-3 text-sm leading-6 outline-none ring-1 ring-foreground/[0.075] placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/45 dark:bg-input/30" />
                            )}
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-col gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="text-xs text-muted-foreground"><span>한 문제당 하나의 메모가 유지되며, 다시 저장하면 기존 메모가 수정돼요.</span></div>
                        <Button type="button" onClick={save} disabled={!dirtyIds.has(selected.id) || saves.keys.has(selected.id)} aria-busy={saves.keys.has(selected.id)} className="hidden sm:min-w-28 md:inline-flex">
                          {dirtyIds.has(selected.id) ? <><NotebookPen />저장</> : <><Check />저장</>}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>

                  <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur md:hidden">
                    <Button type="button" onClick={save} disabled={!dirtyIds.has(selected.id) || saves.keys.has(selected.id)} aria-busy={saves.keys.has(selected.id)} className="h-11 w-full">
                      {dirtyIds.has(selected.id) ? <><NotebookPen />저장</> : <><Check />저장</>}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </TabsContent>
        <TabsContent value="bookmarks" keepMounted>
          <ProblemBookmarks
            problems={problems}
            pendingKeys={reviews.pendingKeys}
            onToggle={reviews.toggle}
            onOpenMemo={(problemId) => {
              setTab("notes")
              setFilter("all")
              setSearch("")
              selectProblem(problemId)
            }}
          />
        </TabsContent>
      </Tabs>
    </div>
  )
}
