import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

// 화면마다 실제 배치와 같은 모양의 회색 판을 보여 줘서, 내용이 오면 판 자리에 그대로 채워지게 한다.
// 반복 애니메이션은 쓰지 않고, 0.2초가 지나도 아직 불러오는 중일 때만 나타난다(loading-delayed).
export function PageSkeleton({ wide = false, children }: { wide?: boolean; children: ReactNode }) {
  return (
    <div className={cn(wide ? "page-container-wide" : "page-container", "loading-delayed")} role="status" aria-label="페이지 불러오는 중">
      {children}
    </div>
  )
}

export function SkeletonBlock({ className }: { className: string }) {
  return <div className={cn("rounded-xl bg-muted", className)} />
}

export function SkeletonCard({ className, children }: { className?: string; children?: ReactNode }) {
  return <div className={cn("flex flex-col gap-4 rounded-2xl bg-card p-5 shadow-sm ring-1 ring-foreground/[0.055]", className)}>{children}</div>
}
