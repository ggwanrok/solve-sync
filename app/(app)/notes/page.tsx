import type { Metadata } from "next"
import { ProblemWorkspace } from "@/components/problem-workspace"
import { getViewerProblemNotes } from "@/lib/server/viewer"

export const metadata: Metadata = {
  title: "문제 | SolveSync",
  description: "풀이한 문제의 메모를 기록하고 북마크한 문제를 모아 복습해요.",
}

// ?problem=플랫폼:문제번호 로 들어오면 그 문제의 메모를 바로 연다(대시보드 풀이 기록의 메모 버튼).
// ?tab=bookmarks 로 들어오면 북마크 탭을 먼저 연다(북마크 추가 토스트의 "보기").
export default async function ProblemsPage({ searchParams }: { searchParams: Promise<{ problem?: string; tab?: string }> }) {
  const [problems, { problem, tab }] = await Promise.all([getViewerProblemNotes(), searchParams])
  return (
    <>
      {/* 화면 첫 줄이 탭이라 보이는 제목 대신 화면 낭독기용 제목을 둔다 */}
      <h1 className="sr-only">문제</h1>
      <ProblemWorkspace initialProblems={problems} initialProblemKey={problem} initialTab={tab === "bookmarks" && !problem ? "bookmarks" : "notes"} />
    </>
  )
}
