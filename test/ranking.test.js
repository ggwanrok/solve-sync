import test from "node:test"
import assert from "node:assert/strict"

test("랭킹 풀이 보너스는 누적 풀이 수에 따라 최대 200점에 수렴한다", async () => {
  const { solveCountBonus } = await import("../lib/ranking.ts")

  assert.equal(solveCountBonus(0), 0)
  assert.equal(solveCountBonus(100), 52)
  assert.equal(solveCountBonus(10_000), 200)
})

test("랭킹 난이도 점수는 상위 레벨일수록 더 큰 폭으로 증가한다", async () => {
  const { RANKING_DIFFICULTY_POINTS } = await import("../lib/ranking.ts")

  assert.deepEqual(RANKING_DIFFICULTY_POINTS, [5, 8, 14, 18, 33, 55])
})

test("공통 티어 가중치는 브론즈5부터 루비1까지 단조 증가한다", async () => {
  const { tierPoints } = await import("../lib/ranking.ts")
  const points = Array.from({ length: 30 }, (_, index) => tierPoints(index + 1))

  assert.deepEqual(points, [
    4, 5, 6, 6, 7, 8, 9, 11, 12, 14, 16, 18, 20, 23, 26,
    29, 33, 38, 43, 48, 55, 62, 71, 80, 91, 103, 117, 133, 151, 171,
  ])
})

test("티어는 그 이하 가장 가까운 프로그래머스 Lv로 내린다", async () => {
  const { levelFromTier } = await import("../lib/ranking.ts")

  assert.deepEqual([1, 2, 5, 6, 11, 12, 16, 17, 21, 30].map(levelFromTier), [0, 0, 0, 1, 2, 3, 3, 4, 5, 5])
})

test("랭킹 난이도 점수는 가장 어려운 100문제만 반영한다", async () => {
  const { rankingBreakdown } = await import("../lib/ranking.ts")
  const breakdown = rankingBreakdown([...Array(101).fill(5), null])

  assert.equal(breakdown.topProblemScore, 5_500)
  assert.equal(breakdown.levelSolved[5], 101)
  assert.equal(breakdown.unknownSolved, 1)
  assert.equal(breakdown.totalSolved, 102)
  assert.equal(breakdown.rankingScore, breakdown.topProblemScore + breakdown.solveBonus)
})

test("유형별 랭킹은 같은 산식의 점수를 축소 없이 사용한다", async () => {
  const { rankingBreakdown } = await import("../lib/ranking.ts")

  assert.equal(rankingBreakdown([5]).rankingScore, 56)
  assert.equal(rankingBreakdown([0]).rankingScore, 6)
  assert.equal(rankingBreakdown([1, 1]).rankingScore, 17)
  assert.equal(rankingBreakdown([]).rankingScore, 0)
})

test("프로그래머스 Lv마다 들어가는 백준 티어 범위가 빈틈없이 이어진다", async () => {
  const { levelTierRange, levelFromTier } = await import("../lib/ranking.ts")
  const ranges = [0, 1, 2, 3, 4, 5].map(levelTierRange)
  assert.deepEqual(ranges, [[1, 5], [6, 9], [10, 11], [12, 16], [17, 20], [21, 30]])
  ranges.forEach(([start, end], level) => {
    assert.equal(levelFromTier(start), level)
    assert.equal(levelFromTier(end), level)
  })
})
