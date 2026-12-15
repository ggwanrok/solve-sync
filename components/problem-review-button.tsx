"use client"

import { Bookmark } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

// pending: 이 북마크를 저장하는 중(스피너). disabled: 다른 일(페이지 불러오기 등) 때문에 잠시 못 누름(스피너 없음).
export function ProblemReviewButton({ needsReview, title, pending, disabled = false, compact = false, onClick }: {
  needsReview: boolean
  title: string
  pending: boolean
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
      disabled={pending || disabled}
      aria-busy={pending}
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
