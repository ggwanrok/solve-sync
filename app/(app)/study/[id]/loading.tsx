import { PageSkeleton, SkeletonBlock, SkeletonCard } from "@/components/page-skeleton"

// 스터디룸 상세 배치: 돌아가기 줄, 방 정보 카드, 그 아래 풀이현황(두 칸 폭)과 참가 인원·라운지.
export default function StudyRoomLoading() {
  return (
    <PageSkeleton>
      <SkeletonBlock className="h-9 w-32" />
      <SkeletonCard className="p-5 sm:p-6">
        <SkeletonBlock className="h-8 w-48" />
        <SkeletonBlock className="h-5 w-full max-w-md" />
        <SkeletonBlock className="h-8 w-56" />
      </SkeletonCard>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-3 lg:col-span-2">
          <SkeletonBlock className="h-9 w-48" />
          <div className="grid gap-3 sm:grid-cols-2">
            {Array.from({ length: 4 }, (_, index) => <SkeletonCard key={index} className="h-28" />)}
          </div>
        </div>
        <div className="flex flex-col gap-6">
          <SkeletonCard className="h-72" />
          <SkeletonCard className="h-96" />
        </div>
      </div>
    </PageSkeleton>
  )
}
