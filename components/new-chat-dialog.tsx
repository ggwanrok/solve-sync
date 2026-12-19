"use client"

import { Check, LoaderCircle } from "lucide-react"
import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { UserAvatar } from "@/components/user-avatar"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { CHAT_ROOM_NAME_MAX } from "@/lib/chat"
import { cn } from "@/lib/utils"
import { createClient } from "@/utils/supabase/client"

export type ChatFriend = { id: string; handle: string; nickname: string | null; avatar_url: string | null }

export function NewChatDialog({
  open,
  onOpenChange,
  excludeIds = [],
  title,
  submitLabel,
  showNameField,
  onSubmit,
  onNavigate,
}: {
  open: boolean
  onOpenChange(open: boolean): void
  excludeIds?: string[]
  title: string
  submitLabel: string
  showNameField: boolean
  onSubmit(friends: ChatFriend[], name: string | null): Promise<void>
  // 대화상자 안 링크로 다른 화면에 갈 때 채팅 덮개도 닫게 한다(휴대폰)
  onNavigate?: () => void
}) {
  const [friends, setFriends] = useState<ChatFriend[] | null>(null)
  // 친구 목록 조회 실패를 "친구가 없음"과 구분한다. attempt를 올리면 다시 불러온다.
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState<string[]>([])
  const [name, setName] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  function close() {
    setQuery("")
    setSelected([])
    setName("")
    setError(null)
    setLoadFailed(false)
    onOpenChange(false)
  }

  useEffect(() => {
    if (!open) return
    let active = true
    void createClient()
      .from("friendships")
      .select("friend:profiles!friendships_friend_id_fkey(id,handle,nickname,avatar_url)")
      .then(({ data, error: loadError }) => {
        if (!active) return
        if (loadError) {
          setLoadFailed(true)
          return
        }
        setLoadFailed(false)
        setFriends((data || []).map((row) => row.friend as unknown as ChatFriend | null).filter((friend): friend is ChatFriend => Boolean(friend)))
      })
    return () => { active = false }
  }, [open, attempt])

  const visible = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return (friends || []).filter((friend) =>
      !excludeIds.includes(friend.id)
      && (!keyword || friend.handle.toLowerCase().includes(keyword) || (friend.nickname || "").toLowerCase().includes(keyword)),
    )
  }, [excludeIds, friends, query])

  function toggle(id: string) {
    setError(null)
    setSelected((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id])
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (selected.length === 0) {
      setError("대화 상대를 선택해 주세요.")
      return
    }
    setPending(true)
    try {
      await onSubmit((friends || []).filter((friend) => selected.includes(friend.id)), name.trim() || null)
      close()
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "요청을 처리하지 못했어요.")
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(value) => { if (pending) return; if (value) onOpenChange(true); else close() }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-3">
          {showNameField && (
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={CHAT_ROOM_NAME_MAX}
              placeholder="채팅방 이름 (선택)"
              aria-label="채팅방 이름"
            />
          )}
          <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="친구 검색" aria-label="친구 검색" />
          <div className="max-h-72 overflow-y-auto rounded-xl border">
            {friends === null && loadFailed ? (
              <div role="alert" className="flex flex-col items-center gap-2 py-8 text-sm text-muted-foreground">
                친구 목록을 불러오지 못했어요
                <Button type="button" variant="outline" size="sm" onClick={() => { setLoadFailed(false); setAttempt((value) => value + 1) }}>다시 시도</Button>
              </div>
            ) : friends === null ? (
              <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />불러오는 중</p>
            ) : friends.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                1:1·그룹 대화는 친구와 할 수 있어요. <Link href="/friends" className="text-primary underline-offset-4 hover:underline" onClick={() => { close(); onNavigate?.() }}>친구 페이지로</Link>
              </p>
            ) : visible.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">{query.trim() ? "검색 결과가 없어요." : "초대할 수 있는 친구가 없어요."}</p>
            ) : (
              <ul>
                {visible.map((friend) => {
                  const checked = selected.includes(friend.id)
                  const label = friend.nickname || friend.handle
                  return (
                    <li key={friend.id}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        onClick={() => toggle(friend.id)}
                        className="flex w-full items-center gap-3 px-3 py-2 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:bg-muted/60"
                      >
                        <UserAvatar name={label} imageUrl={friend.avatar_url} className="size-8" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{label}</span>
                          <span className="block truncate text-xs text-muted-foreground">@{friend.handle}</span>
                        </span>
                        <span className={cn("flex size-5 items-center justify-center rounded-md border", checked && "border-primary bg-primary text-primary-foreground")}>
                          {checked && <Check className="size-3.5" />}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <Button type="submit" disabled={pending} aria-busy={pending}>
            {selected.length > 0 ? `${submitLabel} (${selected.length}명)` : submitLabel}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
