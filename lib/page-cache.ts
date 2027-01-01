import type { DashboardResult } from "@/lib/dashboard"

// 한 번 받은 페이지를 기억해, 되돌아가거나 미리 받아 둔 페이지는 기다리지 않고 바로 보여 준다.
export function createPageCache<T, G extends string>(fetchPage: (page: number, group: G) => Promise<DashboardResult<T>>) {
  let pages = new Map<string, T>()
  let running = new Map<string, Promise<DashboardResult<T>>>()
  const keyOf = (page: number, group: G) => `${group}:${page}`

  return {
    peek: (page: number, group: G) => pages.get(keyOf(page, group)) ?? null,
    set: (page: number, group: G, data: T) => { pages.set(keyOf(page, group), data) },
    update(change: (data: T) => T) { for (const [key, data] of pages) pages.set(key, change(data)) },
    // 미리 받는 중인 페이지를 누르면 새로 요청하지 않고 그 요청을 이어 기다린다.
    load(page: number, group: G) {
      const key = keyOf(page, group)
      const current = running.get(key)
      if (current) return current
      // 받는 사이에 비워졌으면(clear) 옛 결과를 새 목록에 섞지 않는다.
      const [startedPages, startedRunning] = [pages, running]
      const request = fetchPage(page, group)
        .then((result) => {
          if (result.ok) startedPages.set(key, result.data)
          return result
        })
        .finally(() => startedRunning.delete(key))
      running.set(key, request)
      return request
    },
    clear() {
      pages = new Map()
      running = new Map()
    },
  }
}
