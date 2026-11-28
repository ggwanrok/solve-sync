// 백준 페이지에는 티어가 없어서 solved.ac에서 문제 번호로 조회한다. 사용자 정보는 보내지 않는다.
// solved.ac 개발자 약관 4조: 시크릿은 서버에서만 쓴다.

export type BojProblem = { title: string; tier: number | null }

type SolvedacProblem = {
  level: number
  titles: { language: string; title: string; isOriginal: boolean }[]
}

export async function lookupBojProblem(problemId: string): Promise<BojProblem | null> {
  const clientId = process.env.SOLVEDAC_CLIENT_ID
  const clientSecret = process.env.SOLVEDAC_CLIENT_SECRET
  if (!clientId || !clientSecret) return null

  try {
    const response = await fetch(`https://solved.ac/api/v4/problems/${problemId}`, {
      headers: { "x-client-id": clientId, "x-client-secret": clientSecret, accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    })
    if (!response.ok) return null
    const problem = await response.json() as SolvedacProblem
    const title = problem.titles.find((item) => item.language === "ko") || problem.titles.find((item) => item.isOriginal) || problem.titles[0]
    return {
      title: title?.title || "",
      tier: problem.level >= 1 && problem.level <= 30 ? problem.level : null,
    }
  } catch {
    return null
  }
}
