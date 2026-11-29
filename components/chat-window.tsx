"use client"

import { EllipsisVertical, LoaderCircle, Minus, RotateCw, Send, X } from "lucide-react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { sendChatMessage } from "@/app/chat-actions"
import { NewChatDialog } from "@/components/new-chat-dialog"
import { UserAvatar } from "@/components/user-avatar"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import {
  CHAT_MESSAGE_MAX,
  CHAT_ROOM_NAME_MAX,
  chatMemberName,
  chatRoomTitle,
  normalizeChatRoomName,
  unreadReaderCount,
  type ChatMessage,
  type ChatRoom,
} from "@/lib/chat"
import { cn } from "@/lib/utils"
import { createClient } from "@/utils/supabase/client"

type PendingMessage = { id: string; body: string; failed: boolean }

function messageTime(value: string) {
  return new Date(value).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" })
}

export function ChatWindow({
  room,
  viewerId,
  messages,
  hasOlder,
  minimized,
  mobile,
  onToggle,
  onClose,
  onLoadOlder,
  onSent,
  onLeft,
}: {
  room: ChatRoom
  viewerId: string
  messages: ChatMessage[]
  hasOlder: boolean
  minimized: boolean
  mobile: boolean
  onToggle(): void
  onClose(): void
  onLoadOlder(): Promise<void>
  onSent(message: ChatMessage): void
  onLeft(): void
}) {
  const [value, setValue] = useState("")
  const [pending, setPending] = useState<PendingMessage[]>([])
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [nameDraft, setNameDraft] = useState("")
  const [inviteOpen, setInviteOpen] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const lastIdRef = useRef<string | null>(null)
  const heightBeforeOlderRef = useRef<number | null>(null)
  const title = chatRoomTitle(room, viewerId)
  const membersById = new Map(room.members.map((member) => [member.id, member]))
  const lastMessageId = messages.at(-1)?.id ?? null

  useEffect(() => {
    if (minimized || !lastMessageId) return
    void createClient().rpc("mark_chat_read", { target_room_id: room.id }).then(({ error }) => {
      if (error) console.error("chat mark read failed", { roomId: room.id, message: error.message })
    })
  }, [lastMessageId, minimized, room.id])

  useLayoutEffect(() => {
    const element = scrollRef.current
    if (!element) return
    if (heightBeforeOlderRef.current != null) {
      element.scrollTop += element.scrollHeight - heightBeforeOlderRef.current
      heightBeforeOlderRef.current = null
    } else if (lastIdRef.current !== lastMessageId || pending.length > 0) {
      element.scrollTop = element.scrollHeight
    }
    lastIdRef.current = lastMessageId
  }, [lastMessageId, messages.length, pending.length, minimized])

  async function loadOlder() {
    const element = scrollRef.current
    if (!element || loadingOlder || !hasOlder || element.scrollTop > 40) return
    setLoadingOlder(true)
    heightBeforeOlderRef.current = element.scrollHeight
    try {
      await onLoadOlder()
    } catch (error) {
      heightBeforeOlderRef.current = null
      toast.error(error instanceof Error ? error.message : "이전 메시지를 불러오지 못했습니다.")
    } finally {
      setLoadingOlder(false)
    }
  }

  async function deliver(pendingId: string, body: string) {
    const result = await sendChatMessage(room.id, body).catch(() => ({ ok: false as const, message: "메시지를 보내지 못했습니다." }))
    if (result.ok) {
      setPending((current) => current.filter((item) => item.id !== pendingId))
      onSent(result.message)
      return
    }
    setPending((current) => current.map((item) => item.id === pendingId ? { ...item, failed: true } : item))
    toast.error(result.message)
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const body = value.trim()
    if (!body) return
    const pendingId = `pending-${Date.now()}`
    setPending((current) => [...current, { id: pendingId, body, failed: false }])
    setValue("")
    void deliver(pendingId, body)
  }

  function retry(item: PendingMessage) {
    setPending((current) => current.map((entry) => entry.id === item.id ? { ...entry, failed: false } : entry))
    void deliver(item.id, item.body)
  }

  async function runRpc(name: string, args: Record<string, unknown>) {
    const { error } = await createClient().rpc(name, args)
    if (error) throw new Error(error.message)
  }

  async function saveName(event: React.FormEvent) {
    event.preventDefault()
    try {
      await runRpc("rename_chat_room", { target_room_id: room.id, room_name: normalizeChatRoomName(nameDraft) })
      setRenaming(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "채팅방 이름을 바꾸지 못했습니다.")
    }
  }

  async function leave() {
    try {
      await runRpc("leave_chat_room", { target_room_id: room.id })
      onLeft()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "채팅방을 나가지 못했습니다.")
    }
  }

  const unread = room.unread_count

  if (minimized && !mobile) {
    return (
      <div className="pointer-events-auto flex w-44 items-center gap-2 rounded-t-2xl border border-b-0 bg-card px-3 py-2 shadow-lg">
        <button type="button" onClick={onToggle} className="min-w-0 flex-1 truncate text-left text-sm font-medium outline-none focus-visible:underline">
          {title}
        </button>
        {unread > 0 && <span className="rounded-full bg-primary px-1.5 text-[11px] font-semibold leading-[18px] text-primary-foreground">{unread > 99 ? "99+" : unread}</span>}
        <button type="button" onClick={onClose} aria-label={`${title} 대화창 닫기`} className="text-muted-foreground hover:text-foreground"><X className="size-4" /></button>
      </div>
    )
  }

  return (
    <section
      aria-label={`${title} 대화`}
      className={cn(
        "pointer-events-auto flex flex-col bg-card",
        mobile ? "fixed inset-0 z-50" : "h-[26rem] w-72 rounded-t-2xl border border-b-0 shadow-lg",
      )}
    >
      <header className="flex items-center gap-1 border-b px-3 py-2">
        {renaming ? (
          <form onSubmit={saveName} className="flex min-w-0 flex-1 gap-1">
            <Input
              autoFocus
              value={nameDraft}
              onChange={(event) => setNameDraft(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Escape") setRenaming(false) }}
              maxLength={CHAT_ROOM_NAME_MAX}
              placeholder="비우면 멤버 이름으로 표시"
              aria-label="새 채팅방 이름"
              className="h-8"
            />
            <Button type="submit" size="xs">저장</Button>
          </form>
        ) : (
          <button type="button" onClick={mobile ? undefined : onToggle} className="min-w-0 flex-1 truncate text-left text-sm font-semibold outline-none">
            {title}
            {room.is_group && <span className="ml-1 text-xs font-normal text-muted-foreground">{room.members.length}</span>}
          </button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button type="button" variant="ghost" size="icon-xs" aria-label="채팅방 메뉴" />}>
            <EllipsisVertical />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {room.is_group && (
              <>
                <DropdownMenuItem onClick={() => { setNameDraft(room.name || ""); setRenaming(true) }}>이름 변경</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setInviteOpen(true)}>친구 초대</DropdownMenuItem>
              </>
            )}
            <DropdownMenuItem variant="destructive" onClick={() => setConfirmLeave(true)}>나가기</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {!mobile && <Button type="button" variant="ghost" size="icon-xs" onClick={onToggle} aria-label="최소화"><Minus /></Button>}
        <Button type="button" variant="ghost" size="icon-xs" onClick={onClose} aria-label="대화창 닫기"><X /></Button>
      </header>

      {confirmLeave && (
        <div className="flex items-center gap-2 border-b bg-muted/50 px-3 py-2 text-xs" aria-live="polite">
          <span className="flex-1">{room.is_group ? "채팅방을 나갈까요?" : "대화 목록에서 숨길까요?"}</span>
          <Button type="button" variant="outline" size="xs" onClick={() => setConfirmLeave(false)}>취소</Button>
          <Button type="button" variant="destructive" size="xs" onClick={() => void leave()}>나가기</Button>
        </div>
      )}

      <div ref={scrollRef} onScroll={() => void loadOlder()} className="flex flex-1 flex-col gap-1.5 overflow-y-auto px-3 py-3">
        {loadingOlder && <LoaderCircle className="mx-auto size-4 animate-spin text-muted-foreground" />}
        {messages.length === 0 && pending.length === 0 && (
          <p className="m-auto text-center text-xs text-muted-foreground">첫 메시지를 보내보세요.</p>
        )}
        {messages.map((message, index) => {
          if (!message.sender_id) {
            return <p key={message.id} className="my-1 text-center text-[11px] text-muted-foreground">{message.body}</p>
          }
          const mine = message.sender_id === viewerId
          const sender = membersById.get(message.sender_id)
          const senderName = sender ? chatMemberName(sender) : "나간 멤버"
          const showName = !mine && messages[index - 1]?.sender_id !== message.sender_id
          const unreadReaders = unreadReaderCount(message, room.members)
          return (
            <div key={message.id} className={cn("flex gap-2", mine ? "justify-end" : "justify-start", showName && index > 0 && "mt-1.5")}>
              {!mine && (
                <span className="w-7 shrink-0">{showName && <UserAvatar name={senderName} imageUrl={sender?.avatar_url} className="size-7" />}</span>
              )}
              <div className={cn("flex min-w-0 max-w-[80%] flex-col", mine ? "items-end" : "items-start")}>
                {showName && <span className="mb-0.5 text-[11px] text-muted-foreground">{senderName}</span>}
                <div className={cn("flex items-end gap-1", mine && "flex-row-reverse")}>
                  <p className={cn(
                    "min-w-0 whitespace-pre-wrap break-words rounded-2xl px-3 py-1.5 text-sm [overflow-wrap:anywhere]",
                    mine ? "bg-primary text-primary-foreground" : "bg-muted",
                  )}>
                    {message.body}
                  </p>
                  <span className={cn("flex shrink-0 flex-col text-[10px] leading-tight text-muted-foreground", mine ? "items-end" : "items-start")}>
                    {unreadReaders > 0 && <span className="font-semibold text-primary">{unreadReaders}</span>}
                    {messageTime(message.created_at)}
                  </span>
                </div>
              </div>
            </div>
          )
        })}
        {pending.map((item) => (
          <div key={item.id} className="flex flex-col items-end gap-0.5">
            <p className="max-w-[80%] whitespace-pre-wrap break-words rounded-2xl bg-primary/60 px-3 py-1.5 text-sm text-primary-foreground [overflow-wrap:anywhere]">{item.body}</p>
            {item.failed ? (
              <button type="button" onClick={() => retry(item)} className="flex items-center gap-1 text-[11px] text-destructive">
                <RotateCw className="size-3" />전송 실패 · 다시 보내기
              </button>
            ) : (
              <span className="text-[10px] text-muted-foreground">보내는 중</span>
            )}
          </div>
        ))}
      </div>

      <form onSubmit={submit} className="flex gap-1.5 border-t p-2">
        <Input
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && event.nativeEvent.isComposing) event.preventDefault()
          }}
          maxLength={CHAT_MESSAGE_MAX}
          placeholder="메시지 입력"
          aria-label={`${title}에게 보낼 메시지`}
          className="h-9"
        />
        <Button type="submit" size="icon-sm" aria-label="보내기" disabled={!value.trim()}><Send /></Button>
      </form>

      {room.is_group && (
        <NewChatDialog
          open={inviteOpen}
          onOpenChange={setInviteOpen}
          excludeIds={room.members.map((member) => member.id)}
          title="친구 초대"
          submitLabel="초대하기"
          showNameField={false}
          onSubmit={async (friends) => {
            await runRpc("invite_chat_members", { target_room_id: room.id, member_ids: friends.map((friend) => friend.id) })
          }}
        />
      )}
    </section>
  )
}
