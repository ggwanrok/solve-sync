"use client"

import { usePathname, useRouter } from "next/navigation"
import { toast } from "sonner"
import { setProblemReview } from "@/app/problem-review-actions"
import { problemKey, type ProblemRef } from "@/lib/problem-platform"
import { usePendingActions } from "@/lib/use-pending-action"

// pendingKeys는 problemKey(플랫폼:문제 번호)로 관리한다.
export function useProblemReview(onSaved: (problem: ProblemRef, needsReview: boolean) => void) {
  const pending = usePendingActions()
  const router = useRouter()
  const pathname = usePathname()

  async function toggle(problem: ProblemRef, needsReview: boolean) {
    const key = problemKey(problem)
    if (!pending.start(key)) return
    try {
      const result = await setProblemReview(problem, !needsReview)
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      onSaved(problem, result.needsReview)
      // 북마크 탭에서는 해제하면 줄이 바로 사라지므로 되돌릴 수 있게 한다.
      if (!result.needsReview) toast.success("북마크를 해제했어요.", { action: { label: "되돌리기", onClick: () => void toggle(problem, false) } })
      // 북마크는 문제 화면의 북마크 탭에 모인다. 문제 화면 밖이면 바로 가는 버튼을 붙인다.
      else if (pathname.startsWith("/notes")) toast.success("북마크에 추가했어요.")
      else toast.success("북마크에 추가했어요.", { action: { label: "보기", onClick: () => router.push("/notes?tab=bookmarks") } })
    } catch {
      toast.error("북마크를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.")
    } finally {
      pending.finish(key)
    }
  }

  return { pendingKeys: pending.keys, toggle }
}
