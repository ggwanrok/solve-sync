import { levelTierRange } from "@/lib/ranking"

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

// 프로그래머스 Lv 칸에 들어가는 백준 티어 범위 표기. 예: Lv.3 → "G4–P5", Lv.5 → "D5 이상"
export function bojTierRangeLabel(level: number) {
  const [start, end] = levelTierRange(level)
  return end === 30 ? `${bojTierLabel(start)} 이상` : `${bojTierLabel(start)}–${bojTierLabel(end)}`
}

// 스터디 최소 난이도에 해당하는 백준 기준. 예: Lv.3 이상 → "백준 G4 이상"
export function bojMinTierLabel(level: number) {
  return level <= 0 ? "백준 전체" : `백준 ${bojTierLabel(levelTierRange(level)[0])} 이상`
}

// 스터디 최소 난이도 표기. 예: 0 → "모든 난이도", 3 → "Lv.3 · G4 이상"
export function studyDifficultyLabel(level: number) {
  return level <= 0 ? "모든 난이도" : `Lv.${level} · ${bojTierLabel(levelTierRange(level)[0])} 이상`
}
