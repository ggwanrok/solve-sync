import { PageSkeleton, SkeletonBlock, SkeletonCard } from "@/components/page-skeleton"

// 문제 화면 배치: 탭, 그 아래 왼쪽 문제 목록과 오른쪽 메모 편집.
export default function NotesLoading() {
  return (
    <PageSkeleton wide>
      <SkeletonBlock className="h-9 w-56" />
      <div className="grid items-start gap-5 md:grid-cols-[16rem_minmax(0,1fr)]">
        <SkeletonCard>
          <SkeletonBlock className="h-5 w-24" />
          {Array.from({ length: 8 }, (_, index) => <SkeletonBlock key={index} className="h-12" />)}
        </SkeletonCard>
        <SkeletonCard className="hidden md:flex">
          <SkeletonBlock className="h-6 w-1/2" />
          {Array.from({ length: 4 }, (_, index) => <SkeletonBlock key={index} className="h-24" />)}
        </SkeletonCard>
      </div>
    </PageSkeleton>
  )
}
