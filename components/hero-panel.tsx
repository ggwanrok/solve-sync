import type { ReactNode } from "react"
import { ContributionGraph, type ContributionDay } from "@/components/contribution-graph"

// 화면 맨 위 코발트 판(대시보드, 스터디룸, 친구). 화면에서 색이 가장 넓게 쓰이는 곳은 이 판 하나다.
// 왼쪽은 한 줄 제목과 숫자 칸들, 오른쪽(aside)은 화면마다 다른 그림. 좁은 화면에서는 아래로 내려간다.
// 제목은 보통 한 문장(작게)이고, 방 상세처럼 이름이 제목이면 large로 크게 쓰고 subtitle에 소개를 둔다.
export function HeroPanel({ titleId, title, subtitle, large = false, action, aside, children }: {
  titleId: string
  title: ReactNode
  subtitle?: ReactNode
  large?: boolean
  action?: ReactNode
  aside?: ReactNode
  children: ReactNode
}) {
  return (
    <section aria-labelledby={titleId} className="on-hero grid gap-6 rounded-xl bg-hero p-5 text-hero-foreground sm:gap-8 sm:p-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:p-8">
      {/* 넓은 화면에서 제목은 위, 숫자 칸과 오른쪽 그림은 아래 끝을 맞춘다 */}
      <div className="flex min-w-0 flex-col justify-between">
        {/* 자리가 모자라면(모바일 방 상세의 알림 버튼) 버튼이 다음 줄로 내려간다 */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-64">
            <h1 id={titleId} className={large ? "text-2xl font-bold tracking-[-0.03em] break-keep [overflow-wrap:anywhere]" : "text-[15px] font-medium text-hero-foreground/90"}>{title}</h1>
            {subtitle && <div className="mt-1.5 text-sm leading-6 break-keep [overflow-wrap:anywhere] text-hero-foreground/80">{subtitle}</div>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
        {/* 모바일에서는 숫자와 간격을 줄여 첫 판이 화면을 다 차지하지 않게 한다 */}
        <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:mt-7 sm:grid-cols-4 sm:gap-x-8 sm:gap-y-6">{children}</div>
      </div>
      {aside && <div className="min-w-0 lg:self-end lg:justify-self-end">{aside}</div>}
    </section>
  )
}

export function HeroStat({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-hero-foreground/80">{label}</p>
      <p className="mt-1 flex h-9 items-baseline text-3xl leading-9 font-bold tracking-[-0.03em] sm:mt-1.5 sm:h-10 sm:text-4xl sm:leading-10">{children}</p>
    </div>
  )
}

export function HeroUnit({ children }: { children: ReactNode }) {
  return <span className="ml-1 text-sm font-medium tracking-normal text-hero-foreground/80">{children}</span>
}

// 최근 16주 잔디를 흰색 농도로(.on-hero). 마지막 칸이 오늘이다. 화면 낭독기에는 푼 날 수를 한 줄로 읽어 준다.
export function HeroGrass({ data, label = "최근 16주" }: { data: ContributionDay[]; label?: string }) {
  const activeDays = data.filter((day) => day.problems.length > 0).length
  return (
    <div role="img" aria-label={`${label} 중 ${activeDays}일 풀었어요`} className="w-fit max-w-full">
      <ContributionGraph data={data} labels={false} />
      <p className="mt-2 flex justify-between text-[11px] text-hero-foreground/80"><span>16주 전</span><span>오늘</span></p>
    </div>
  )
}
