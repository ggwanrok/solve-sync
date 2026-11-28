import type { SupabaseClient } from "@supabase/supabase-js"
import type { SolvedProblemNote } from "@/lib/problem-memo"

// 오래된 풀이에서 지정한 복습 문제도 빠지지 않도록 DB 응답 제한보다 작은 단위로 조회한다.
export async function loadProblemNotes(supabase: SupabaseClient, userId: string): Promise<SolvedProblemNote[]> {
  const problems: SolvedProblemNote[] = []
  const pageSize = 500
  for (let offset = 0; ; offset += pageSize) {
    const { data: solves, error: solveError } = await supabase.from("solve_events")
      .select("id,platform,problem_id,title,url,language,problem_type,difficulty,tier,accepted_at")
      .eq("user_id", userId)
      .order("accepted_at", { ascending: false }).order("id", { ascending: false })
      .range(offset, offset + pageSize - 1)
    if (solveError) throw new Error("풀이 목록을 불러오지 못했습니다.", { cause: solveError })
    if (!solves?.length) break

    const problemIds = solves.map((solve) => solve.problem_id)
    const [memos, reviews] = await Promise.all([
      supabase.from("problem_memos")
        .select("platform,problem_id,algorithm_tags,approach,solution_code,difficulty_reason,learnings,updated_at")
        .eq("user_id", userId).in("problem_id", problemIds),
      supabase.from("problem_reviews").select("platform,problem_id")
        .eq("user_id", userId).in("problem_id", problemIds),
    ])
    if (memos.error || reviews.error) {
      throw new Error("문제 메모와 복습 지정을 불러오지 못했습니다.", { cause: memos.error || reviews.error })
    }
    // 같은 번호라도 플랫폼이 다르면 다른 문제다.
    const keyOf = (row: { platform: string; problem_id: string }) => `${row.platform}:${row.problem_id}`
    const memoByProblem = new Map((memos.data || []).map((memo) => [keyOf(memo), memo]))
    const reviewKeys = new Set((reviews.data || []).map(keyOf))
    for (const solve of solves) {
      const memo = memoByProblem.get(keyOf(solve))
      problems.push({
        id: solve.id,
        platform: solve.platform,
        problemId: solve.problem_id,
        title: solve.title || `문제 ${solve.problem_id}`,
        url: solve.url,
        language: solve.language,
        problemType: solve.problem_type,
        difficulty: solve.difficulty,
        tier: solve.tier,
        acceptedAt: solve.accepted_at,
        needsReview: reviewKeys.has(keyOf(solve)),
        memo: memo ? {
          algorithmTags: memo.algorithm_tags,
          approach: memo.approach,
          solutionCode: memo.solution_code,
          difficultyReason: memo.difficulty_reason,
          learnings: memo.learnings,
          updatedAt: memo.updated_at,
        } : null,
      })
    }
    if (solves.length < pageSize) break
  }
  return problems
}
