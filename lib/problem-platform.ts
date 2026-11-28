// 같은 문제 번호가 플랫폼마다 다른 문제이므로, 풀이·복습·메모는 항상 (플랫폼, 문제 번호)로 구분한다.
export const PROBLEM_PLATFORMS = ["programmers", "boj"] as const
export type ProblemPlatform = (typeof PROBLEM_PLATFORMS)[number]
export type ProblemRef = { platform: ProblemPlatform; problemId: string }

export const PLATFORM_LABELS: Record<ProblemPlatform, string> = {
  programmers: "프로그래머스",
  boj: "백준",
}

export function isProblemPlatform(value: unknown): value is ProblemPlatform {
  return typeof value === "string" && (PROBLEM_PLATFORMS as readonly string[]).includes(value)
}

export function problemKey({ platform, problemId }: ProblemRef) {
  return `${platform}:${problemId}`
}

// solved.ac 레벨(1 브론즈5 ~ 30 루비1)을 "G4" 같은 짧은 표기로 바꾼다.
export function bojTierLabel(tier: number) {
  if (!Number.isInteger(tier) || tier < 1 || tier > 30) return null
  return `${"BSGPDR"[Math.floor((tier - 1) / 5)]}${5 - ((tier - 1) % 5)}`
}
