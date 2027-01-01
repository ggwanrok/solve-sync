import { loadRankingPage, loadSolvesPage } from "@/lib/dashboard-data"
import { getViewer } from "@/lib/server/viewer"
import type { DashboardRankingPage, DashboardResult, DashboardSolvesPage, DashboardSummary } from "@/lib/dashboard"

export async function getDashboardRanking(): Promise<DashboardResult<DashboardRankingPage>> {
  const { supabase, user } = await getViewer()
  return user ? loadRankingPage(supabase) : { ok: false, message: "로그인이 필요해요." }
}

export async function getDashboardSolves(): Promise<DashboardResult<DashboardSolvesPage>> {
  const { supabase, user } = await getViewer()
  return user ? loadSolvesPage(supabase, user.id) : { ok: false, message: "로그인이 필요해요." }
}

export async function getDashboardSummary(): Promise<DashboardSummary | null> {
  const { supabase, user } = await getViewer()
  if (!user) return null
  const { data, error } = await supabase.rpc("dashboard_solve_summary")
  if (error || !data) {
    console.error("dashboard solve summary failed", error)
    return null
  }
  return data as DashboardSummary
}
