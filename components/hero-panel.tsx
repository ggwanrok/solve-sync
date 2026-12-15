import type { ReactNode } from "react"
import { ContributionGraph, type ContributionDay } from "@/components/contribution-graph"

// 화면 맨 위 코발트 판(대시보드, 스터디룸, 친구). 화면에서 색이 가장 넓게 쓰이는 곳은 이 판 하나다.
// 왼쪽은 한 줄 제목과 숫자 칸들, 오른쪽(aside)은 화면마다 다른 그림. 좁은 화면에서는 아래로 내려간다.
export function HeroPanel({ titleId, title, action, aside, children }: {
  titleId: string
  title: ReactNode
  action?: ReactNode
  aside?: ReactNode
  children: ReactNode
}) {
  return (
    <section aria-labelledby={titleId} className="on-hero grid gap-8 rounded-xl bg-hero p-6 text-hero-foreground lg:grid-cols-[minmax(0,1fr)_auto] lg:p-8">
      {/* 넓은 화면에서 제목은 위, 숫자 칸과 오른쪽 그림은 아래 끝을 맞춘다 */}
      <div className="flex min-w-0 flex-col justify-between">
        <div className="flex items-start justify-between gap-3">
          <h1 id={titleId} className="text-[15px] font-medium text-hero-foreground/90">{title}</h1>
          {action}
        </div>
        <div className="mt-7 grid grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-4">{children}</div>
      </div>
      {aside && <div className="min-w-0 lg:self-end lg:justify-self-end">{aside}</div>}
    </section>
  )
}

export function HeroStat({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-hero-foreground/80">{label}</p>
      <p className="mt-1.5 flex h-10 items-baseline text-4xl leading-10 font-bold tracking-[-0.03em]">{children}</p>
    </div>
  )
}

export function HeroUnit({ children }: { children: ReactNode }) {
  return <span className="ml-1 text-sm font-medium tracking-normal text-hero-foreground/80">{children}</span>
}

// 최근 16주 잔디를 흰색 농도로(.on-hero). 마지막 칸이 오늘이다.
export function HeroGrass({ data }: { data: ContributionDay[] }) {
  return (
    <div className="w-fit max-w-full">
      <ContributionGraph data={data} labels={false} />
      <p className="mt-2 flex justify-between text-[11px] text-hero-foreground/80"><span>16주 전</span><span>오늘</span></p>
    </div>
  )
}
