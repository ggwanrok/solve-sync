const assert = require("node:assert/strict")
const { test } = require("node:test")

test("날짜와 시각은 한국 시간 기준, 시각은 24시간제로 표시한다", async () => {
  const { formatDate, formatTime, formatMonthDayTime, formatDateTime } = await import("../lib/date-format.ts")
  const afternoon = "2026-08-31T15:07:00+09:00"
  const midnight = "2026-08-31T00:07:00+09:00"

  assert.equal(formatTime(afternoon), "15:07")
  assert.equal(formatTime(midnight), "00:07")
  assert.equal(formatDate(afternoon), "2026. 8. 31.")
  assert.equal(formatMonthDayTime(afternoon), "8. 31. 15:07")
  assert.equal(formatDateTime(midnight), "2026. 8. 31. 00:07")
  // UTC로는 전날이어도 한국 날짜로 보인다.
  assert.equal(formatDate("2026-08-30T15:30:00Z"), "2026. 8. 31.")
  assert.doesNotMatch(formatMonthDayTime(afternoon), /오전|오후/)
})
