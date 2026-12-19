const assert = require("node:assert/strict")
const { test } = require("node:test")

test("로그인 뒤 돌아갈 주소는 같은 사이트의 화면만 받는다", async () => {
  const { safeNextPath } = await import("../lib/auth-next.ts")
  const origin = "https://solve.example"

  assert.equal(safeNextPath("/study/abc?comment=1", origin), "/study/abc?comment=1")
  assert.equal(safeNextPath("/extension/connect?state=x", origin), "/extension/connect?state=x")
  assert.equal(safeNextPath(null, origin), null)
  assert.equal(safeNextPath("https://evil.example/", origin), null)
  assert.equal(safeNextPath("//evil.example", origin), null)
  assert.equal(safeNextPath("/\\evil.example", origin), null)
  assert.equal(safeNextPath("/login?next=/", origin), null)
  assert.equal(safeNextPath("/auth/callback", origin), null)
  assert.equal(safeNextPath("/api/account", origin), null)
  assert.equal(safeNextPath("/onboarding", origin), null)
})
