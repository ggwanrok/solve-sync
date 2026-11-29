import { createHash } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { NextResponse } from "next/server"
import { levelFromTier } from "@/lib/ranking"
import { bojTierLabel } from "@/lib/problem-platform"
import { lookupBojProblem } from "@/lib/server/boj"
import { loadMemoPrompt } from "@/lib/server/memo-prompt"

export const runtime = "nodejs"

const hash = (value: string) => createHash("sha256").update(value).digest("base64url")

// 확장 프로그램이 백준 채점 현황에서 본인 제출의 "맞았습니다"를 감지해 보낸다.
// 티어는 solved.ac에서 조회해 공통 티어 점수로 알고리즘 랭킹에 합산한다.
export async function POST(request: Request) {
  const authorization = request.headers.get("authorization") || ""
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : ""
  if (!token) return NextResponse.json({ error: "연동 토큰이 필요합니다." }, { status: 401 })

  let input: Record<string, unknown>
  try {
    input = await request.json()
  } catch {
    return NextResponse.json({ error: "올바른 JSON 요청이 필요합니다." }, { status: 400 })
  }

  const problemId = String(input.problemId || "")
  if (!/^\d{1,6}$/.test(problemId)) return NextResponse.json({ error: "유효한 문제 번호가 필요합니다." }, { status: 400 })
  const language = typeof input.language === "string" && input.language.trim() ? input.language.trim().slice(0, 40) : null
  const acceptedAt = input.acceptedAt ? new Date(String(input.acceptedAt)) : new Date()
  if (Number.isNaN(acceptedAt.getTime()) || acceptedAt.getTime() > Date.now() + 5 * 60_000) {
    return NextResponse.json({ error: "유효한 정답 시각이 필요합니다." }, { status: 400 })
  }

  const secretKey = process.env.SUPABASE_SECRET_KEY
  if (!secretKey) return NextResponse.json({ error: "서버 설정이 완료되지 않았습니다." }, { status: 503 })
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: connection, error: connectionError } = await supabase
    .from("extension_connections")
    .select("user_id")
    .eq("token_hash", hash(token))
    .maybeSingle()
  if (connectionError) return NextResponse.json({ error: "연동 정보를 확인하지 못했습니다." }, { status: 500 })
  if (!connection) return NextResponse.json({ error: "유효하지 않은 연동 토큰입니다." }, { status: 401 })

  // 조회 실패 시 티어 없이(0점, 풀이 수 보너스만) 저장하고, 같은 문제가 다시 들어오면 아래에서 티어를 채운다.
  const problem = await lookupBojProblem(problemId)
  const fallbackTitle = typeof input.title === "string" ? input.title.trim().slice(0, 200) : ""
  const tier = problem?.tier ?? null

  const { data: event, error } = await supabase
    .from("solve_events")
    .upsert({
      user_id: connection.user_id,
      platform: "boj",
      problem_id: problemId,
      title: problem?.title || fallbackTitle || `${problemId}번`,
      url: `https://www.acmicpc.net/problem/${problemId}`,
      language,
      problem_type: "algorithm",
      tier,
      difficulty: tier == null ? null : levelFromTier(tier),
      accepted_at: acceptedAt.toISOString(),
    }, { onConflict: "user_id,platform,problem_id", ignoreDuplicates: true })
    .select("id")
    .maybeSingle()
  if (error) return NextResponse.json({ error: "풀이 기록을 저장하지 못했습니다." }, { status: 500 })

  // 이미 저장된 풀이인데 예전에 티어 조회가 실패했다면, 이번에 받은 티어로 채운다.
  if (!event && tier != null) {
    const { error: tierError } = await supabase.from("solve_events")
      .update({ tier, difficulty: levelFromTier(tier), ...(problem?.title ? { title: problem.title } : {}) })
      .eq("user_id", connection.user_id).eq("platform", "boj").eq("problem_id", problemId)
      .is("tier", null)
    if (tierError) console.error("boj tier backfill failed", { problemId, code: tierError.code })
  }

  await supabase.from("extension_connections").update({ last_seen_at: new Date().toISOString() }).eq("token_hash", hash(token))

  // 프로그래머스와 같은 메모 창을 연다. 창 상단에 보일 제목과 백준 티어도 함께 준다.
  const memoPrompt = await loadMemoPrompt(supabase, connection.user_id, "boj", problemId)
  const duplicate = !event
  return NextResponse.json({
    event: event ? { id: event.id } : null,
    duplicate,
    memoPrompt: { ...memoPrompt, problem: { title: problem?.title || fallbackTitle || `${problemId}번`, tierLabel: tier == null ? null : bojTierLabel(tier) } },
  }, { status: duplicate ? 200 : 201 })
}
