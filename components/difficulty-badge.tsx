import { difficultyLabel, type Difficulty } from "@/lib/difficulty"
import { cn } from "@/lib/utils"

// 난이도 색은 점 하나에만 쓴다. 목록의 글자와 테두리는 조용한 중성색이다.
const dotStyles: Record<Difficulty, string> = {
  "Lv.0": "bg-difficulty-0",
  "Lv.1": "bg-difficulty-1",
  "Lv.2": "bg-difficulty-2",
  "Lv.3": "bg-difficulty-3",
  "Lv.4": "bg-difficulty-4",
  "Lv.5": "bg-difficulty-5",
}

const badgeClass = "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-xs text-muted-foreground ring-1 ring-inset ring-border"

export function DifficultyBadge({ level, className }: { level: Difficulty; className?: string }) {
  return (
    <span className={cn(badgeClass, className)}>
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", dotStyles[level])} />
      {level}
    </span>
  )
}

export function ProblemDifficultyBadge({ difficulty, className }: { difficulty: unknown; className?: string }) {
  const level = difficultyLabel(difficulty)
  if (level) return <DifficultyBadge level={level} className={className} />

  return <span className={cn(badgeClass, "font-sans text-[11px]", className)}>난이도 미확인</span>
}
