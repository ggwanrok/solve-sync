import type { Metadata } from "next"
import { ProblemWorkspace } from "@/components/problem-workspace"
import { getViewerProblemNotes } from "@/lib/server/viewer"

export const metadata: Metadata = {
  title: "문제 | SolveSync",
  description: "풀이한 문제의 메모를 기록하고 북마크한 문제를 모아 복습합니다.",
}

// ?problem=플랫폼:문제번호 로 들어오면 그 문제의 메모를 바로 연다(대시보드 풀이 기록의 메모 버튼).
export default async function ProblemsPage({ searchParams }: { searchParams: Promise<{ problem?: string }> }) {
  const [problems, { problem }] = await Promise.all([getViewerProblemNotes(), searchParams])
  return <ProblemWorkspace initialProblems={problems} initialProblemKey={problem} />
}
