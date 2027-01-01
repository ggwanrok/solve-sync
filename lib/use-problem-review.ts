"use client"

import { usePathname, useRouter } from "next/navigation"
import { useRef } from "react"
import { toast } from "sonner"
import { setProblemReview } from "@/app/problem-review-actions"
import { problemKey, type ProblemRef } from "@/lib/problem-platform"

// 누르면 저장을 기다리지 않고 바로 바꿔 보여 주고(onChange), 저장에 실패하면 마지막으로 저장된 값으로 되돌린다.
export function useProblemReview(onChange: (problem: ProblemRef, needsReview: boolean) => void) {
  const router = useRouter()
  const pathname = usePathname()
  // 저장 중인 문제마다 마지막으로 고른 값(problemKey로 관리). 저장하는 사이 다시 누르면 끝난 뒤 그 값으로 한 번 더 저장한다.
  const wantedRef = useRef(new Map<string, boolean>())

  async function toggle(problem: ProblemRef, needsReview: boolean) {
    const key = problemKey(problem)
    const wanted = wantedRef.current
    const saving = wanted.has(key)
    wanted.set(key, !needsReview)
    onChange(problem, !needsReview)
    if (saving) return

    let saved = needsReview
    try {
      while (wanted.get(key) !== saved) {
        const next = wanted.get(key)!
        const result = await setProblemReview(problem, next)
        if (!result.ok) {
          onChange(problem, saved)
          toast.error(result.message)
          return
        }
        saved = next
      }
      if (saved === needsReview) return
      // 북마크 탭에서는 해제하면 줄이 바로 사라지므로 되돌릴 수 있게 한다.
      if (!saved) toast.success("북마크를 해제했어요.", { action: { label: "되돌리기", onClick: () => void toggle(problem, false) } })
      // 북마크는 문제 화면의 북마크 탭에 모인다. 문제 화면 밖이면 바로 가는 버튼을 붙인다.
      else if (pathname.startsWith("/notes")) toast.success("북마크에 추가했어요.")
      else toast.success("북마크에 추가했어요.", { action: { label: "보기", onClick: () => router.push("/notes#bookmarks") } })
    } catch {
      onChange(problem, saved)
      toast.error("북마크를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.")
    } finally {
      wanted.delete(key)
    }
  }

  return { toggle }
}
