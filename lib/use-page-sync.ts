"use client"

import { usePathname, useRouter } from "next/navigation"
import { useCallback, useEffect, useRef } from "react"
import { createClient } from "@/utils/supabase/client"

// 누르면 받아 둔 화면을 바로 보여 주고(next.config의 staleTimes), 오래된 화면은 보여 준 뒤에 뒤에서 새로 받는다.
// router.refresh()는 미리 받아 둔 메뉴 화면까지 모두 버린다. 그래서 필요할 때만, 그리고 서버를 먼저 깨운 뒤에 부른다.
const MOVE_FRESH_MS = 60_000
const RETURN_FRESH_MS = 5 * 60_000

// 다른 창에 다녀오는 사이 바뀔 만한 내 것의 개수: 풀이, 연결한 기기, 받은 친구 요청, 안 읽은 알림.
// 웹 서버를 거치지 않고 DB에 바로 물어 가볍다. 하나라도 못 받으면 null.
async function accountVersion(accountId: string) {
  const supabase = createClient()
  const head = { count: "exact", head: true } as const
  const [solves, devices, requests, unread] = await Promise.all([
    supabase.from("solve_events").select("id", head).eq("user_id", accountId),
    supabase.from("extension_connections").select("installation_id", head).eq("user_id", accountId),
    supabase.from("friend_requests").select("id", head).eq("receiver_id", accountId).eq("status", "pending"),
    supabase.rpc("unread_study_notification_count"),
  ])
  if (solves.error || devices.error || requests.error || unread.error) return null
  return [solves.count, devices.count, requests.count, unread.data].join(":")
}

export function usePageSync(accountId: string) {
  const router = useRouter()
  const pathname = usePathname()
  const syncedAtRef = useRef(0)
  const versionRef = useRef<string | null>(null)
  const runningRef = useRef(false)

  const sync = useCallback(async () => {
    if (runningRef.current) return
    runningRef.current = true
    try {
      // 쉬던 서버가 깨어나는 데 1초 넘게 걸린다. 그동안 메뉴를 눌러도 받아 둔 화면이 바로 열리게, 깨어난 다음에 버린다.
      await fetch(window.location.pathname, { method: "HEAD", cache: "no-store" }).catch(() => undefined)
      syncedAtRef.current = Date.now()
      router.refresh()
    } finally {
      runningRef.current = false
    }
  }, [router])

  // 다른 창에 다녀왔을 때: 그사이 내 것이 바뀌었거나 화면을 받은 지 오래됐을 때만 새로 받는다.
  const syncOnReturn = useCallback(async () => {
    const version = await accountVersion(accountId)
    const changed = version !== null && version !== versionRef.current
    if (version !== null) versionRef.current = version
    if (changed || Date.now() - syncedAtRef.current >= RETURN_FRESH_MS) await sync()
  }, [accountId, sync])

  useEffect(() => {
    syncedAtRef.current = Date.now()
    void accountVersion(accountId).then((version) => { versionRef.current ??= version })
  }, [accountId])

  // 메뉴를 옮겼을 때: 받아 둔 화면이 오래된 것이면 먼저 보여 준 뒤 새 내용으로 바꾼다.
  useEffect(() => {
    if (Date.now() - syncedAtRef.current >= MOVE_FRESH_MS) void sync()
  }, [pathname, sync])

  return { sync, syncOnReturn }
}
