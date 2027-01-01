"use client"

import { useEffect, useEffectEvent, useState } from "react"
import { DASHBOARD_PAGE_SIZE, type DashboardResult } from "@/lib/dashboard"
import { createPageCache } from "@/lib/page-cache"
import { useActionTransition } from "@/lib/use-pending-action"

// 대시보드의 페이지 목록(랭킹, 풀이 기록). group은 목록의 종류(랭킹의 알고리즘/SQL)이고 첫 번째 group의 1페이지가 서버에서 온다.
// 다음에 누를 만한 페이지(앞뒤 페이지, 다른 종류의 1페이지)를 미리 받아 두어 누르면 바로 바뀐다.
export function useDashboardPage<T extends { page: number; totalCount: number }, G extends string>(
  initialResult: DashboardResult<T>,
  groups: readonly G[],
  fetchPage: (page: number, group: G) => Promise<DashboardResult<T>>,
) {
  const [cache] = useState(() => createPageCache(fetchPage))
  const [group, setGroup] = useState(groups[0])
  const [data, setData] = useState(initialResult.ok ? initialResult.data : null)
  const [error, setError] = useState(initialResult.ok ? null : initialResult.message)
  const [pending, run] = useActionTransition()

  function show(next: T, nextGroup: G) {
    setError(null)
    setData(next)
    setGroup(nextGroup)
  }

  function loadPage(page: number, nextGroup = group) {
    const ready = cache.peek(page, nextGroup)
    if (ready) return show(ready, nextGroup)
    run(async () => {
      setError(null)
      try {
        const result = await cache.load(page, nextGroup)
        if (result.ok) show(result.data, nextGroup)
        else setError(result.message)
      } catch {
        setError("목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.")
      }
    })
  }

  // 목록의 한 부분만 고칠 때(북마크). 다른 페이지에 다녀와도 남게 기억해 둔 페이지도 함께 고친다.
  function updateData(change: (current: T) => T) {
    cache.update(change)
    setData((current) => current && change(current))
  }

  // 서버가 화면을 새로 보내면 기억해 둔 페이지를 버리고, 보던 종류와 페이지 그대로 새 내용으로 바꾼다.
  const [seenResult, setSeenResult] = useState(initialResult)
  if (seenResult !== initialResult) {
    setSeenResult(initialResult)
    if (initialResult.ok && (!data || (group === groups[0] && data.page === initialResult.data.page))) show(initialResult.data, groups[0])
  }
  const resetCache = useEffectEvent((result: DashboardResult<T>) => {
    if (!result.ok) return
    cache.clear()
    cache.set(result.data.page, groups[0], result.data)
    if (!data || data === result.data) return
    void cache.load(data.page, group).then((fresh) => {
      if (fresh.ok) setData((current) => current === data ? fresh.data : current)
    }).catch(() => undefined)
  })
  useEffect(() => { resetCache(initialResult) }, [initialResult])

  const preload = useEffectEvent((current: T) => {
    const pages: [number, G][] = groups.filter((other) => other !== group).map((other) => [1, other])
    if (current.page * DASHBOARD_PAGE_SIZE < current.totalCount) pages.push([current.page + 1, group])
    if (current.page > 1) pages.push([current.page - 1, group])
    // 실패해도 알리지 않는다. 눌렀을 때 다시 받고, 그때도 실패하면 알린다.
    for (const [page, other] of pages) if (!cache.peek(page, other)) void cache.load(page, other).catch(() => undefined)
  })
  useEffect(() => { if (data) preload(data) }, [data])

  return { data, group, updateData, error, pending, loadPage }
}
