import { createHash } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { NextResponse } from "next/server"
import { levelFromTier } from "@/lib/ranking"
import { lookupBojProblem } from "@/lib/server/boj"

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

  // ponytail: 조회 실패 시 티어 없이(0점, 풀이 수 보너스만) 저장한다. 나중에 채우려면 tier null 행을 재조회하는 작업을 추가.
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

  await supabase.from("extension_connections").update({ last_seen_at: new Date().toISOString() }).eq("token_hash", hash(token))

  const duplicate = !event
  return NextResponse.json({
    event: event ? { id: event.id } : null,
    duplicate,
    memoPrompt: { enabled: false, memo: null },
  }, { status: duplicate ? 200 : 201 })
}
