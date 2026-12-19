"use client"

import { EllipsisVertical, LoaderCircle, RotateCw, Send, X } from "lucide-react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { sendChatMessage } from "@/app/chat-actions"
import { ConfirmPopover } from "@/components/confirm-popover"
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
import { useActionTransition } from "@/lib/use-pending-action"
import { cn } from "@/lib/utils"
import { createClient } from "@/utils/supabase/client"
import { formatTime } from "@/lib/date-format"

type PendingMessage = { id: string; body: string; failed: boolean }


export function ChatWindow({
  room,
  viewerId,
  messages,
  status,
  hasOlder,
  visible,
  onClose,
  onRetry,
  onLoadOlder,
  onSent,
  onLeft,
}: {
  room: ChatRoom
  viewerId: string
  messages: ChatMessage[]
  // 처음 불러오는 중이거나 실패했을 때 빈 대화("첫 메시지를 보내 보세요")로 보이지 않게 구분한다.
  status: "loading" | "failed" | "ready"
  hasOlder: boolean
  visible: boolean
  onClose(): void
  onRetry(): void
  onLoadOlder(): Promise<void>
  onSent(message: ChatMessage): void
  onLeft(): void
}) {
  const [value, setValue] = useState("")
  // 서버가 "보낼 수 없음"이라고 했거나(can_send=false) 보내다가 권한 오류가 났으면 입력칸 대신 안내를 보인다.
  const [sendBlocked, setSendBlocked] = useState(false)
  const blocked = room.can_send === false || sendBlocked
  const [pending, setPending] = useState<PendingMessage[]>([])
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [nameDraft, setNameDraft] = useState("")
  const [inviteOpen, setInviteOpen] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [leaving, runLeave] = useActionTransition()
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const lastIdRef = useRef<string | null>(null)
  const heightBeforeOlderRef = useRef<number | null>(null)
  // 위로 올려 이전 대화를 읽는 중이면 새 메시지가 와도 맨 아래로 끌어내리지 않는다.
  const nearBottomRef = useRef(true)
  const title = chatRoomTitle(room, viewerId)
  const membersById = new Map(room.members.map((member) => [member.id, member]))
  const lastMessageId = messages.at(-1)?.id ?? null

  useEffect(() => {
    // 최소화로 가려져 있을 때는 읽음 처리하지 않는다.
    if (!visible || !lastMessageId) return
    void createClient().rpc("mark_chat_read", { target_room_id: room.id }).then(({ error }) => {
      if (error) console.error("chat mark read failed", { roomId: room.id, message: error.message })
    })
  }, [lastMessageId, room.id, visible])

  useLayoutEffect(() => {
    const element = scrollRef.current
    if (!element) return
    if (heightBeforeOlderRef.current != null) {
      element.scrollTop += element.scrollHeight - heightBeforeOlderRef.current
      heightBeforeOlderRef.current = null
    } else if (lastIdRef.current !== lastMessageId || pending.length > 0) {
      const mine = messages.at(-1)?.sender_id === viewerId
      if (lastIdRef.current === null || nearBottomRef.current || mine || pending.length > 0) element.scrollTop = element.scrollHeight
    }
    lastIdRef.current = lastMessageId
  }, [lastMessageId, messages, pending.length, viewerId])

  async function loadOlder() {
    const element = scrollRef.current
    if (!element || loadingOlder || !hasOlder || element.scrollTop > 40) return
    setLoadingOlder(true)
    heightBeforeOlderRef.current = element.scrollHeight
    try {
      await onLoadOlder()
    } catch (error) {
      heightBeforeOlderRef.current = null
      toast.error(error instanceof Error ? error.message : "이전 메시지를 불러오지 못했어요.")
    } finally {
      setLoadingOlder(false)
    }
  }

  async function deliver(pendingId: string, body: string) {
    const result = await sendChatMessage(room.id, body).catch(() => ({ ok: false as const, message: "메시지를 보내지 못했어요.", retry: true }))
    if (result.ok) {
      setPending((current) => current.filter((item) => item.id !== pendingId))
      onSent(result.message)
      return
    }
    // 권한이 없어 다시 보내도 안 되면 말풍선을 지우고 입력칸을 막는다("다시 보내기"를 권하지 않는다).
    if (result.retry === false) {
      setPending((current) => current.filter((item) => item.id !== pendingId))
      setSendBlocked(true)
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
      toast.error(error instanceof Error ? error.message : "채팅방 이름을 바꾸지 못했어요.")
    }
  }

  function leave() {
    runLeave(async () => {
      try {
        await runRpc("leave_chat_room", { target_room_id: room.id })
        setConfirmLeave(false)
        onLeft()
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "채팅방을 나가지 못했어요.")
      }
    })
  }

  return (
    <section aria-label={`${title} 대화`} className="flex h-full w-full flex-col bg-card">
      <header className="flex items-center gap-1 border-b px-3 py-2">
        {renaming ? (
          <form onSubmit={saveName} className="flex min-w-0 flex-1 gap-1">
            <Input
              autoFocus
              value={nameDraft}
              onChange={(event) => setNameDraft(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); setRenaming(false) } }}
              maxLength={CHAT_ROOM_NAME_MAX}
              placeholder="비우면 멤버 이름으로 표시"
              aria-label="새 채팅방 이름"
              className="h-8"
            />
            <Button type="submit" size="xs">저장</Button>
          </form>
        ) : (
          <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">
            {title}
            {room.is_group && <span className="ml-1 text-xs font-normal text-muted-foreground">{room.members.length}</span>}
          </h2>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button ref={menuButtonRef} type="button" variant="ghost" size="icon-xs" aria-label="채팅방 메뉴" />}>
            <EllipsisVertical />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {room.is_group && (
              <>
                <DropdownMenuItem onClick={() => { setNameDraft(room.name || ""); setRenaming(true) }}>이름 변경</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setInviteOpen(true)}>친구 초대</DropdownMenuItem>
              </>
            )}
            <DropdownMenuItem variant="destructive" onClick={() => setConfirmLeave(true)}>{room.is_group ? "나가기" : "대화 숨기기"}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button type="button" variant="ghost" size="icon-xs" onClick={onClose} aria-label="대화창 닫기"><X /></Button>
      </header>

      {/* 메뉴는 누르면 닫히므로 확인은 메뉴 버튼 아래에 띄운다. */}
      <ConfirmPopover
        open={confirmLeave}
        onOpenChange={setConfirmLeave}
        anchor={menuButtonRef}
        title={room.is_group ? "채팅방을 나갈까요?" : "대화 목록에서 숨길까요?"}
        description={room.is_group ? "나가면 다시 초대받기 전까지 이 방의 대화를 볼 수 없어요." : "상대가 새 메시지를 보내면 다시 목록에 나타나요."}
        confirmLabel={room.is_group ? "나가기" : "숨기기"}
        pending={leaving}
        onConfirm={leave}
      />

      <div ref={scrollRef} onScroll={(event) => {
        const element = event.currentTarget
        nearBottomRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80
        void loadOlder()
      }} className="flex flex-1 flex-col gap-1.5 overflow-y-auto px-3 py-3">
        {loadingOlder && <LoaderCircle className="mx-auto size-4 animate-spin text-muted-foreground" />}
        {messages.length === 0 && pending.length === 0 && (
          status === "loading" ? (
            <p className="loading-delayed m-auto text-xs text-muted-foreground">불러오는 중</p>
          ) : status === "failed" ? (
            <div role="alert" className="m-auto flex flex-col items-center gap-2 text-xs text-muted-foreground">
              메시지를 불러오지 못했어요
              <Button type="button" variant="outline" size="xs" onClick={onRetry}>다시 시도</Button>
            </div>
          ) : (
            <p className="m-auto text-center text-xs text-muted-foreground">첫 메시지를 보내 보세요.</p>
          )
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
                  <span className={cn("flex shrink-0 flex-col text-[11px] leading-tight text-muted-foreground", mine ? "items-end" : "items-start")}>
                    {unreadReaders > 0 && <span className="font-semibold text-primary">{unreadReaders}</span>}
                    {formatTime(message.created_at)}
                  </span>
                </div>
              </div>
            </div>
          )
        })}
        {pending.map((item) => (
          <div key={item.id} className="flex flex-col items-end gap-0.5">
            <p className="max-w-[80%] whitespace-pre-wrap break-words rounded-2xl bg-primary px-3 py-1.5 text-sm text-primary-foreground [overflow-wrap:anywhere]">{item.body}</p>
            {item.failed ? (
              <button type="button" onClick={() => retry(item)} className="flex items-center gap-1 text-[11px] text-destructive">
                <RotateCw className="size-3" />전송 실패, 다시 보내기
              </button>
            ) : (
              <span className="text-[11px] text-muted-foreground">보내는 중</span>
            )}
          </div>
        ))}
      </div>

      {blocked ? (
        <p role="status" className="border-t p-3 text-center text-xs text-muted-foreground">
          {room.is_group ? "이 대화에는 더 이상 메시지를 보낼 수 없어요." : "친구가 아니어서 메시지를 보낼 수 없어요."}
        </p>
      ) : (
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
      )}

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
