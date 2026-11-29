const assert = require("node:assert/strict")
const { readFileSync } = require("node:fs")
const { test } = require("node:test")
const vm = require("node:vm")
const ts = require("typescript")
const { createClient } = require("@supabase/supabase-js")

const routeSource = readFileSync(new URL("../app/api/events/boj/accepted/route.ts", `file://${__filename}`), "utf8")
const routeScript = ts.transpileModule(routeSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

async function acceptedRoute(problem, { duplicate = false, memoPrompt = false } = {}) {
  const writes = []
  const client = createClient("https://example.supabase.co", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input, init) => {
      const table = new URL(input).pathname.split("/").at(-1)
      if (init.method === "GET") {
        if (table === "profiles") return Response.json([{ problem_memo_prompt_enabled: memoPrompt }])
        if (table === "problem_memos") return Response.json(memoPrompt ? [{ algorithm_tags: "구현", approach: "", solution_code: "", difficulty_reason: "", learnings: "" }] : [])
        return Response.json([{ user_id: "viewer" }])
      }
      writes.push({ table, method: init.method, body: JSON.parse(init.body) })
      return Response.json(table === "solve_events" && init.method === "POST" && !duplicate ? [{ id: "solve" }] : [])
    } },
  })
  const modules = {
    "node:crypto": require("node:crypto"),
    "@supabase/supabase-js": { createClient: () => client },
    "next/server": require("next/server"),
    "@/lib/ranking": await import("../lib/ranking.ts"),
    "@/lib/server/boj": { lookupBojProblem: async () => problem },
    "@/lib/server/memo-prompt": await import("../lib/server/memo-prompt.ts"),
    "@/lib/problem-platform": { bojTierLabel: (tier) => `T${tier}` },
  }
  const context = vm.createContext({
    exports: {},
    require: (name) => {
      assert.ok(Object.hasOwn(modules, name), `Unexpected route dependency: ${name}`)
      return modules[name]
    },
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co", SUPABASE_SECRET_KEY: "test-key" } },
    console,
  })
  vm.runInContext(routeScript, context)
  return {
    writes,
    post: (input) => context.exports.POST(new Request("https://example.com/api/events/boj/accepted", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer test-token" },
      body: JSON.stringify(input),
    })),
  }
}

const savedSolve = (route) => route.writes.find((write) => write.table === "solve_events" && write.method === "POST").body

test("solved.ac 티어로 백준 풀이를 알고리즘 공통 티어에 저장한다", async () => {
  const route = await acceptedRoute({ title: "LCS", tier: 13 })
  const response = await route.post({ problemId: "9251", title: "LCS (DOM)", language: "C++17" })
  assert.equal(response.status, 201)
  const saved = savedSolve(route)
  assert.equal(saved.platform, "boj")
  assert.equal(saved.problem_type, "algorithm")
  assert.equal(saved.title, "LCS")
  assert.equal(saved.url, "https://www.acmicpc.net/problem/9251")
  assert.equal(saved.tier, 13)
  assert.equal(saved.difficulty, 3)
  assert.equal(saved.language, "C++17")
})

test("티어 조회에 실패해도 화면 제목으로 풀이를 저장한다", async () => {
  const route = await acceptedRoute(null)
  assert.equal((await route.post({ problemId: "1000", title: "A+B" })).status, 201)
  const saved = savedSolve(route)
  assert.equal(saved.title, "A+B")
  assert.equal(saved.tier, null)
  assert.equal(saved.difficulty, null)
})

test("문제 번호가 숫자가 아니면 거부한다", async () => {
  const route = await acceptedRoute(null)
  assert.equal((await route.post({ problemId: "../1000" })).status, 400)
  assert.equal(route.writes.length, 0)
})

test("이미 저장된 풀이의 비어 있는 티어를 다시 들어온 조회 결과로 채운다", async () => {
  const route = await acceptedRoute({ title: "A+B", tier: 1 }, { duplicate: true })
  assert.equal((await route.post({ problemId: "1000" })).status, 200)
  const update = route.writes.find((write) => write.table === "solve_events" && write.method === "PATCH")
  assert.deepEqual(update.body, { tier: 1, difficulty: 0, title: "A+B" })
})

test("티어 조회에 다시 실패하면 기존 풀이를 건드리지 않는다", async () => {
  const route = await acceptedRoute(null, { duplicate: true })
  assert.equal((await route.post({ problemId: "1000" })).status, 200)
  assert.equal(route.writes.some((write) => write.method === "PATCH" && write.table === "solve_events"), false)
})

test("메모 창 설정을 켠 사용자에게 백준 문제 메모 창 정보를 돌려준다", async () => {
  const route = await acceptedRoute({ title: "LCS", tier: 11 }, { memoPrompt: true })
  const body = await (await route.post({ problemId: "9251" })).json()
  assert.equal(body.memoPrompt.enabled, true)
  assert.equal(body.memoPrompt.memo.algorithmTags, "구현")
  assert.deepEqual(body.memoPrompt.problem, { title: "LCS", tierLabel: "T11" })
})
