"use client"

import { toast } from "sonner"
import { setProblemReview } from "@/app/problem-review-actions"
import { problemKey, type ProblemRef } from "@/lib/problem-platform"
import { usePendingActions } from "@/lib/use-pending-action"

// pendingKeys는 problemKey(플랫폼:문제 번호)로 관리한다.
export function useProblemReview(onSaved: (problem: ProblemRef, needsReview: boolean) => void) {
  const pending = usePendingActions()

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
      toast.success(result.needsReview ? "북마크에 추가했습니다." : "북마크를 해제했습니다.")
    } catch {
      toast.error("복습 지정을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.")
    } finally {
      pending.finish(key)
    }
  }

  return { pendingKeys: pending.keys, toggle }
}
