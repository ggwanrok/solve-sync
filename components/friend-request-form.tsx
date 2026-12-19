"use client"

import { useEffect, useRef, useState } from "react"
import { LoaderCircle, Search, UserPlus } from "lucide-react"
import { toast } from "sonner"
import { sendFriendRequest } from "@/app/actions"
import { UserAvatar } from "@/components/user-avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { usePendingAction } from "@/lib/use-pending-action"
import { authenticatedFetch } from "@/lib/authenticated-fetch"
import { koreanMessage } from "@/lib/korean-message"

type SearchProfile = {
  id: string
  handle: string
  nickname: string
  avatar_url: string | null
}

type SearchStatus = "idle" | "loading" | "done"

// relations: 이미 친구인 사람, 내가 요청을 보낸 사람, 나에게 요청한 사람의 id(친구 화면이 이미 받아 둔 값).
export type FriendRelations = { friendIds: string[]; sentIds: string[]; receivedIds: string[] }

export function FriendRequestForm({ relations }: { relations: FriendRelations }) {
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<SearchProfile[]>([])
  const [searchStatus, setSearchStatus] = useState<SearchStatus>("idle")
  const [pendingHandle, setPendingHandle] = useState<string | null>(null)
  // 결과는 아래 친구 목록을 밀지 않게 입력칸 아래에 띄운다. 바깥을 누르거나 Esc를 누르면 닫는다.
  const [panelOpen, setPanelOpen] = useState(true)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!panelOpen) return
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setPanelOpen(false)
    }
    document.addEventListener("pointerdown", close)
    return () => document.removeEventListener("pointerdown", close)
  }, [panelOpen])
  const request = usePendingAction()
  const normalizedHandle = query.trim().replace(/^@+/, "")
  // 이 화면에서 방금 요청을 보냈거나 친구가 된 사람(새로고침 전까지 줄에 바로 보여 준다)
  const [doneByHandle, setDoneByHandle] = useState<Record<string, "sent" | "friend">>({})
  const [strippedInput, setStrippedInput] = useState(false)

  useEffect(() => {
    if (!normalizedHandle) return

    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void authenticatedFetch(`/api/friends/search?q=${encodeURIComponent(normalizedHandle)}`, { signal: controller.signal })
        .then(async (response) => {
          const result = await response.json() as { error?: string; profiles?: SearchProfile[] }
          if (controller.signal.aborted) return
          if (!response.ok) throw new Error(result.error || "아이디를 검색하지 못했어요.")
          setResults(result.profiles || [])
          setSearchStatus("done")
        })
        .catch((error) => {
          if (controller.signal.aborted) return
          setResults([])
          setSearchStatus("done")
          toast.error(error instanceof Error ? error.message : "아이디를 검색하지 못했어요.")
        })
    }, 250)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [normalizedHandle])

  async function requestFriend(handle: string) {
    if (!request.start()) return
    setPendingHandle(handle)

    try {
      const formData = new FormData()
      formData.set("handle", handle)
      const result = await sendFriendRequest(formData)

      if (result.status === "sent" || result.status === "accepted") {
        setDoneByHandle((current) => ({ ...current, [handle]: result.status === "accepted" ? "friend" : "sent" }))
        toast.success(result.message)
      } else if (["already_sent", "incoming_pending", "already_friends"].includes(result.status)) {
        toast.info(result.message)
      } else {
        toast.error(result.message)
      }
    } catch (error) {
      toast.error(koreanMessage(error, "친구 요청을 보내지 못했어요."))
    } finally {
      setPendingHandle(null)
      request.finish()
    }
  }

  // 입력란의 Enter는 검색만 한다(검색은 입력하는 대로 돈다). 요청은 결과 줄의 버튼으로 보낸다.
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
  }

  function updateQuery(value: string) {
    const sanitized = value.toLowerCase().replace(/[^@a-z0-9_]/g, "")
    // 아이디에 쓸 수 없는 글자(한글, 점, 공백 등)를 지웠으면 이유를 알려 준다.
    setStrippedInput(sanitized.length < value.toLowerCase().length)
    const nextQuery = sanitized.startsWith("@")
      ? `@${sanitized.slice(1).replace(/@/g, "")}`
      : sanitized.replace(/@/g, "")
    setQuery(nextQuery)
    setPanelOpen(true)
    setResults([])
    setSearchStatus(nextQuery.replace(/^@+/, "") ? "loading" : "idle")
  }

  return (
    <div ref={rootRef} className="relative z-20">
      <form onSubmit={submit} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            name="handle"
            value={query}
            onChange={(event) => updateQuery(event.target.value)}
            onFocus={() => setPanelOpen(true)}
            onKeyDown={(event) => { if (event.key === "Escape") setPanelOpen(false) }}
            placeholder="@아이디로 친구 검색"
            className="pl-10"
            maxLength={21}
            autoComplete="off"
            disabled={pendingHandle !== null}
            required
          />
        </div>
      </form>
      {strippedInput && <p className="mt-1.5 text-xs text-muted-foreground">아이디는 영문 소문자, 숫자, 밑줄(_)만 쓸 수 있어요.</p>}

      {panelOpen && normalizedHandle && searchStatus !== "idle" && (
        <div className="absolute inset-x-0 top-full mt-2 overflow-hidden rounded-2xl bg-card shadow-overlay ring-1 ring-foreground/[0.075]" aria-live="polite">
          {searchStatus === "loading" ? (
            <div className="flex items-center justify-center gap-2 px-4 py-5 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" />아이디 검색 중
            </div>
          ) : results.length ? (
            <ul className="divide-y">
              {results.map((profile) => {
                const name = profile.nickname || profile.handle
                const pending = pendingHandle === profile.handle
                const status = doneByHandle[profile.handle]
                  ?? (relations.friendIds.includes(profile.id) ? "friend" : relations.sentIds.includes(profile.id) ? "sent" : relations.receivedIds.includes(profile.id) ? "received" : "none")
                return (
                  <li key={profile.id} className="flex items-center gap-3 px-3 py-2.5">
                    <UserAvatar name={name} imageUrl={profile.avatar_url} className="size-9" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{name}</p>
                      <p className="truncate text-xs text-muted-foreground">@{profile.handle}</p>
                    </div>
                    {status === "friend" ? (
                      <span className="shrink-0 text-xs font-medium text-primary">친구</span>
                    ) : status === "sent" ? (
                      <span className="shrink-0 text-xs text-muted-foreground">요청 보냄</span>
                    ) : (
                      // 나에게 요청한 사람은 같은 버튼으로 바로 친구가 된다(서로 요청하면 자동 수락).
                      <Button type="button" size="xs" variant="outline" onClick={() => void requestFriend(profile.handle)} disabled={pendingHandle !== null} aria-busy={pending}>
                        <UserPlus />
                        {status === "received" ? "수락" : "친구 요청"}
                      </Button>
                    )}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="px-4 py-5 text-center text-sm text-muted-foreground">일치하는 아이디가 없어요.</p>
          )}
        </div>
      )}
    </div>
  )
}
