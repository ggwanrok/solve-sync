// 백준 페이지에는 티어가 없어서 solved.ac에서 문제 번호로 조회한다. 사용자 정보는 보내지 않는다.
// solved.ac 개발자 약관 4조: 시크릿은 서버에서만 쓴다.

export type BojProblem = { title: string; tier: number | null }

type SolvedacProblem = {
  level: number
  titles: { language: string; title: string; isOriginal: boolean }[]
}

// 실패해도 풀이 저장은 막지 않지만, 원인은 Vercel 로그에 남긴다.
// 401 INVALID_CLIENT = 키 오류, 403 + text/html = Cloudflare 차단, missing_credentials = 환경변수 없음
export async function lookupBojProblem(problemId: string): Promise<BojProblem | null> {
  // 대시보드에 붙여 넣을 때 섞인 공백·줄바꿈 때문에 INVALID_CLIENT가 나는 경우가 많다.
  const clientId = process.env.SOLVEDAC_CLIENT_ID?.trim()
  const clientSecret = process.env.SOLVEDAC_CLIENT_SECRET?.trim()
  if (!clientId || !clientSecret) {
    console.error("solved.ac problem lookup skipped", { problemId, reason: "missing_credentials" })
    return null
  }

  try {
    const response = await fetch(`https://solved.ac/api/v4/problems/${problemId}`, {
      headers: { "x-client-id": clientId, "x-client-secret": clientSecret, accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    })
    if (!response.ok) {
      const contentType = response.headers.get("content-type") || ""
      const body = contentType.includes("json") ? await response.json().catch(() => null) as { error?: { code?: string } } | null : null
      console.error("solved.ac problem lookup failed", { problemId, status: response.status, contentType, code: body?.error?.code ?? null })
      return null
    }
    const problem = await response.json() as SolvedacProblem
    const title = problem.titles.find((item) => item.language === "ko") || problem.titles.find((item) => item.isOriginal) || problem.titles[0]
    return {
      title: title?.title || "",
      tier: problem.level >= 1 && problem.level <= 30 ? problem.level : null,
    }
  } catch (error) {
    console.error("solved.ac problem lookup failed", { problemId, error: error instanceof Error ? error.message : String(error) })
    return null
  }
}
