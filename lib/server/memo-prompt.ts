import type { SupabaseClient } from "@supabase/supabase-js"

export type MemoPromptMemo = {
  algorithmTags: string
  approach: string
  solutionCode: string
  difficultyReason: string
  learnings: string
}

// 정답 직후 확장 프로그램이 문제 메모 창을 열지, 열면 어떤 기존 메모를 채울지 정한다. 조회 실패는 로그만 남기고 메모 없이 진행한다.
export async function loadMemoPrompt(supabase: SupabaseClient, userId: string, platform: "programmers" | "boj", problemId: string) {
  const { data: preference, error: preferenceError } = await supabase
    .from("profiles")
    .select("problem_memo_prompt_enabled")
    .eq("id", userId)
    .maybeSingle()
  if (preferenceError) {
    console.error("problem memo prompt preference failed", { userId, code: preferenceError.code, message: preferenceError.message })
  }

  const enabled = Boolean(preference?.problem_memo_prompt_enabled)
  let memo: MemoPromptMemo | null = null
  if (enabled) {
    const { data: storedMemo, error: memoError } = await supabase
      .from("problem_memos")
      .select("algorithm_tags,approach,solution_code,difficulty_reason,learnings")
      .eq("user_id", userId)
      .eq("platform", platform)
      .eq("problem_id", problemId)
      .maybeSingle()
    if (memoError) {
      console.error("problem memo prompt preload failed", { userId, platform, problemId, code: memoError.code, message: memoError.message })
    } else if (storedMemo) {
      memo = {
        algorithmTags: storedMemo.algorithm_tags,
        approach: storedMemo.approach,
        solutionCode: storedMemo.solution_code,
        difficultyReason: storedMemo.difficulty_reason,
        learnings: storedMemo.learnings,
      }
    }
  }
  return { enabled, memo }
}
