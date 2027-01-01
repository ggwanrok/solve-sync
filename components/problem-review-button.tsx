"use client"

import { Bookmark } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

// 누르면 저장을 기다리지 않고 바로 바뀐다(useProblemReview). disabled: 페이지를 불러오는 동안 잠시 못 누름.
export function ProblemReviewButton({ needsReview, title, disabled = false, compact = false, onClick }: {
  needsReview: boolean
  title: string
  disabled?: boolean
  compact?: boolean
  onClick: () => void
}) {
  const label = `${title}: 북마크 ${needsReview ? "해제" : "추가"}`
  return (
    <Button
      type="button"
      variant={compact ? "ghost" : needsReview ? "secondary" : "outline"}
      size={compact ? "icon" : "default"}
      className={cn(needsReview && "text-primary")}
      disabled={disabled}
      aria-pressed={needsReview}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Bookmark className={cn("size-4", needsReview && "fill-current")} />
      {!compact && "북마크"}
    </Button>
  )
}
