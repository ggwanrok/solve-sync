const assert = require("node:assert/strict")
const { test } = require("node:test")

const pageCache = import("../lib/page-cache.ts")
const ok = (data) => ({ ok: true, data })

test("받은 페이지는 종류별로 기억하고, 받는 중이면 같은 요청을 함께 기다린다", async () => {
  const { createPageCache } = await pageCache
  let calls = 0
  const cache = createPageCache(async (page, group) => { calls++; return ok(`${group}${page}`) })
  assert.equal(cache.peek(1, "sql"), null)
  await Promise.all([cache.load(1, "sql"), cache.load(1, "sql")])
  assert.equal(calls, 1)
  assert.equal(cache.peek(1, "sql"), "sql1")
  assert.equal(cache.peek(1, "algorithm"), null)
})

test("실패한 페이지는 기억하지 않아 다시 받을 수 있다", async () => {
  const { createPageCache } = await pageCache
  const results = [{ ok: false, message: "실패" }, ok("둘째")]
  const cache = createPageCache(async () => results.shift())
  assert.equal((await cache.load(1, "a")).ok, false)
  assert.equal(cache.peek(1, "a"), null)
  await cache.load(1, "a")
  assert.equal(cache.peek(1, "a"), "둘째")

  const broken = createPageCache(async () => { throw new Error("끊김") })
  await assert.rejects(broken.load(1, "a"))
  await assert.rejects(broken.load(1, "a"))
})

test("비운 뒤에 늦게 온 옛 결과는 새 목록에 섞이지 않는다", async () => {
  const { createPageCache } = await pageCache
  const waiting = []
  const cache = createPageCache(() => new Promise((resolve) => waiting.push(resolve)))
  const old = cache.load(2, "a")
  cache.clear()
  const fresh = cache.load(2, "a")
  waiting[1](ok("새것"))
  await fresh
  waiting[0](ok("옛것"))
  await old
  assert.equal(cache.peek(2, "a"), "새것")
})

test("한 부분을 고치면 기억해 둔 모든 페이지에 반영한다", async () => {
  const { createPageCache } = await pageCache
  const cache = createPageCache(async (page) => ok(page))
  await Promise.all([cache.load(1, "a"), cache.load(2, "a")])
  cache.update((value) => value * 10)
  assert.deepEqual([cache.peek(1, "a"), cache.peek(2, "a")], [10, 20])
})
