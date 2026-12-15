import { PageSkeleton, SkeletonBlock, SkeletonCard } from "@/components/page-skeleton"

// 대시보드 배치: 나의 기록 카드, 그 아래 랭킹과 풀이 기록 두 칸.
export default function DashboardLoading() {
  return (
    <PageSkeleton>
      <SkeletonCard>
        <SkeletonBlock className="h-5 w-20" />
        <div className="grid grid-cols-2 gap-6 lg:w-1/2">
          {Array.from({ length: 4 }, (_, index) => <SkeletonBlock key={index} className="h-14" />)}
        </div>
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
