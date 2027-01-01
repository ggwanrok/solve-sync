import type { Metadata } from "next"
import { ProblemWorkspace } from "@/components/problem-workspace"
import { getViewerProblemNotes } from "@/lib/server/viewer"

export const metadata: Metadata = {
  title: "문제 | SolveSync",
  description: "풀이한 문제의 메모를 기록하고 북마크한 문제를 모아 복습해요.",
}

export default async function ProblemsPage() {
  const problems = await getViewerProblemNotes()
  return (
    <>
      {/* 화면 첫 줄이 탭이라 보이는 제목 대신 화면 낭독기용 제목을 둔다 */}
      <h1 className="sr-only">문제</h1>
      <ProblemWorkspace initialProblems={problems} />
    </>
  )
}
