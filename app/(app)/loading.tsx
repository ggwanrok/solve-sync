import { PageSkeleton, SkeletonBlock, SkeletonCard } from "@/components/page-skeleton"

// 대시보드 배치: 코발트 첫 판, 단계별 풀이 막대, 그 아래 랭킹과 풀이 기록 두 칸.
export default function DashboardLoading() {
  return (
    <PageSkeleton>
      <SkeletonBlock className="h-[23rem] bg-hero sm:h-[20.5rem] lg:h-[12.5rem]" />
      <SkeletonCard>
        <SkeletonBlock className="h-5 w-32" />
        <SkeletonBlock className="h-16" />
      </SkeletonCard>
      <div className="grid gap-6 lg:grid-cols-2">
        {Array.from({ length: 2 }, (_, card) => (
          <SkeletonCard key={card}>
            <SkeletonBlock className="h-5 w-20" />
            {Array.from({ length: 10 }, (_, row) => <SkeletonBlock key={row} className="h-12" />)}
          </SkeletonCard>
        ))}
      </div>
    </PageSkeleton>
  )
}
