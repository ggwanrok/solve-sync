import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { DashboardRankings } from "@/components/dashboard-ranking"
import { DashboardSolvesCard } from "@/components/dashboard-solves"
import { GettingStartedGuide } from "@/components/getting-started-guide"
import { getDashboardRanking, getDashboardSolves, getDashboardSummary } from "@/lib/server/dashboard"
import { getViewer, getViewerContributions, getViewerExtensions, getViewerProfile } from "@/lib/server/viewer"

// 브라우저 탭에서 화면을 구분할 수 있게 화면마다 제목을 단다.
export const metadata: Metadata = { title: "대시보드 | SolveSync" }

export default async function DashboardPage() {
  const { supabase, user } = await getViewer()
  if (!user) redirect("/login")
  const [extensions, profile, contributions, solvesResult, rankingResult, summary, friendsResult] = await Promise.all([
    getViewerExtensions(),
    getViewerProfile(),
    getViewerContributions(),
    getDashboardSolves(),
    getDashboardRanking(),
    getDashboardSummary(),
    // 랭킹에서 연 프로필에 "대화하기"와 "친구 요청" 중 무엇을 보여 줄지 정한다. 실패하면 버튼 없이 보여 준다.
    supabase.from("friendships").select("friend_id").eq("user_id", user.id),
  ])
  const friendIds = friendsResult.error ? null : friendsResult.data.map((row) => row.friend_id as string)

  return (
    <div className="page-container">
      {!profile?.guide_completed_at && <GettingStartedGuide deviceConnected={(extensions?.length ?? 0) > 0} />}
      {!summary && <p role="alert" className="text-sm text-destructive">학습 통계를 불러오지 못했어요. 잠시 후 새로고침해 주세요.</p>}
      {/* 새 풀이가 들어오면(탭으로 돌아올 때 새로 받음) 목록 상태를 새로 시작해, 위 숫자와 아래 목록이 어긋나지 않게 한다. */}
      <DashboardRankings
        key={summary?.totalSolved ?? "none"}
        initialResult={rankingResult}
        viewerId={user.id}
        viewerName={profile?.nickname || profile?.handle || ""}
        contributions={contributions}
        friendIds={friendIds}
        summary={summary ? { totalSolved: summary.totalSolved, currentStreak: summary.currentStreak } : null}
      >
        <DashboardSolvesCard key={summary?.totalSolved ?? "none"} initialResult={solvesResult} />
      </DashboardRankings>
    </div>
  )
}
