import { PageSkeleton, SkeletonBlock, SkeletonCard } from "@/components/page-skeleton"

// 친구 배치: 코발트 첫 판, 검색 줄, 그 아래 내 친구(두 칸 폭)와 받은/보낸 요청.
export default function FriendsLoading() {
  return (
    <PageSkeleton>
      <SkeletonBlock className="h-[23rem] bg-hero lg:h-[12.5rem]" />
      <div className="flex gap-2">
        <SkeletonBlock className="h-11 flex-1" />
        <SkeletonBlock className="h-10 w-28" />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <SkeletonCard className="lg:col-span-2">
          <SkeletonBlock className="h-5 w-20" />
          <div className="grid gap-3 sm:grid-cols-2">
            {Array.from({ length: 6 }, (_, index) => <SkeletonBlock key={index} className="h-16" />)}
          </div>
        </SkeletonCard>
        <SkeletonCard className="min-h-[26rem]">
          <SkeletonBlock className="h-5 w-20" />
        </SkeletonCard>
      </div>
    </PageSkeleton>
  )
}
