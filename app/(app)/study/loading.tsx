import { PageSkeleton, SkeletonBlock, SkeletonCard } from "@/components/page-skeleton"

// 스터디룸 목록 배치: 코발트 첫 판, 검색 카드, 보기 전환 줄, 방 카드 격자.
export default function StudyDirectoryLoading() {
  return (
    <PageSkeleton>
      <SkeletonBlock className="h-[25rem] bg-hero sm:h-[22.25rem] lg:h-[14.25rem]" />
      <SkeletonCard>
        <SkeletonBlock className="h-11 w-full" />
      </SkeletonCard>
      <SkeletonBlock className="h-11 w-72" />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, index) => (
          <SkeletonCard key={index} className="gap-5 p-5 sm:p-6">
            <SkeletonBlock className="h-5 w-2/3" />
            <SkeletonBlock className="h-10 w-full" />
            <SkeletonBlock className="h-11 w-full" />
            <SkeletonBlock className="h-9 w-full" />
          </SkeletonCard>
        ))}
      </div>
    </PageSkeleton>
  )
}
