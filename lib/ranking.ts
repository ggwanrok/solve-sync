export const RANKING_TOP_PROBLEM_LIMIT = 100
export const RANKING_SOLVE_BONUS_MAX = 200
export const RANKING_SOLVE_BONUS_DECAY = 0.997
// 공통 난이도 척도는 solved.ac 레벨(1 브론즈5 ~ 30 루비1)이다. supabase/common-tier-score.sql과 같아야 한다.
// 프로그래머스 Lv0~5 → 브론즈4, 실버5, 실버1, 골드4, 플래티넘4, 다이아5
export const PROGRAMMERS_LEVEL_TIERS = [2, 6, 10, 12, 17, 21] as const

// 티어당 약 1.13배: 브론즈4 5점, 다이아5 55점, 루비1 171점
export function tierPoints(tier: number) {
  return Math.round(5 * 11 ** ((tier - 2) / 19))
}

export const RANKING_DIFFICULTY_POINTS = PROGRAMMERS_LEVEL_TIERS.map(tierPoints)

// 프로그래머스 Lv 하나에 들어가는 백준 티어 범위(포함). Lv.0은 브론즈 전체, Lv.5는 다이아 이상 전체다.
export function levelTierRange(level: number): [number, number] {
  const start = level === 0 ? 1 : PROGRAMMERS_LEVEL_TIERS[level]
  const end = level === PROGRAMMERS_LEVEL_TIERS.length - 1 ? 30 : PROGRAMMERS_LEVEL_TIERS[level + 1] - 1
  return [start, end]
}

// 티어를 그 이하로 가장 가까운 프로그래머스 Lv로 내린다. 스터디 난이도 필터와 Lv 분포에 쓴다.
export function levelFromTier(tier: number) {
  return PROGRAMMERS_LEVEL_TIERS.reduce((level, levelTier, index) => tier >= levelTier ? index : level, 0)
}

type RankingDifficultyLevel = 0 | 1 | 2 | 3 | 4 | 5

export type RankingBreakdown = {
  rankingScore: number
  topProblemScore: number
  solveBonus: number
  totalSolved: number
  levelSolved: Record<RankingDifficultyLevel, number>
  unknownSolved: number
}

export function solveCountBonus(totalSolved: number) {
  const normalized = Math.max(0, Math.floor(totalSolved))
  return Math.round(RANKING_SOLVE_BONUS_MAX * (1 - RANKING_SOLVE_BONUS_DECAY ** normalized))
}

function rankingDifficultyLevel(value: unknown): RankingDifficultyLevel | null {
  if (value == null || (typeof value !== "number" && typeof value !== "string")) return null
  if (typeof value === "string" && value.trim() === "") return null
  const normalized = typeof value === "string" ? value.trim().replace(/^Lv\./, "") : value
  const level = Number(normalized)
  return Number.isInteger(level) && level >= 0 && level <= 5 ? level as RankingDifficultyLevel : null
}

export function rankingBreakdown(difficulties: readonly unknown[]): RankingBreakdown {
  const levelSolved: Record<RankingDifficultyLevel, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
  const ratedPoints: number[] = []
  let unknownSolved = 0

  difficulties.forEach((difficulty) => {
    const level = rankingDifficultyLevel(difficulty)
    if (level == null) {
      unknownSolved += 1
      return
    }

    levelSolved[level] += 1
    ratedPoints.push(RANKING_DIFFICULTY_POINTS[level])
  })

  const topProblemScore = ratedPoints
    .sort((left, right) => right - left)
    .slice(0, RANKING_TOP_PROBLEM_LIMIT)
    .reduce((total, points) => total + points, 0)
  const solveBonus = solveCountBonus(difficulties.length)

  return {
    rankingScore: topProblemScore + solveBonus,
    topProblemScore,
    solveBonus,
    totalSolved: difficulties.length,
    levelSolved,
    unknownSolved,
  }
}
