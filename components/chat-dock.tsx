"use client"

import { ChevronDown, ChevronUp, MessageCircle, Plus, X } from "lucide-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { ChatWindow } from "@/components/chat-window"
import { NewChatDialog, type ChatFriend } from "@/components/new-chat-dialog"
import { Button } from "@/components/ui/button"
import { chatRoomTitle, mergeChatMessages, type ChatMember, type ChatMessage, type ChatRoom } from "@/lib/chat"
import { cn } from "@/lib/utils"
import { createClient } from "@/utils/supabase/client"

const PAGE_SIZE = 50
const MESSAGE_COLUMNS = "id,room_id,sender_id,body,created_at"

type OpenWindow = { id: string; minimized: boolean }
type MemberRow = { room_id: string; user_id: string; joined_at?: string; last_read_at?: string; left_at?: string | null }

async function fetchChatRooms() {
  const { data, error } = await createClient().rpc("get_chat_rooms")
  if (error) {
    console.error("chat rooms load failed", { message: error.message })
    return null
  }
  return (data || []) as ChatRoom[]
}

function badge(count: number) {
  return count > 99 ? "99+" : String(count)
}

export function ChatDock({ viewerId }: { viewerId: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [rooms, setRooms] = useState<ChatRoom[]>([])
  const [loaded, setLoaded] = useState(false)
  // 1:1 방은 첫 메시지 전까지 목록에 없으므로 열려 있는 동안만 여기 보관한다.
  const [draftRooms, setDraftRooms] = useState<Record<string, ChatRoom>>({})
  const [messagesByRoom, setMessagesByRoom] = useState<Record<string, ChatMessage[]>>({})
  const [hasOlderByRoom, setHasOlderByRoom] = useState<Record<string, boolean>>({})
  const [openWindows, setOpenWindows] = useState<OpenWindow[]>([])
  const [collapsed, setCollapsed] = useState(true)
  const [newChatOpen, setNewChatOpen] = useState(false)
  const [desktop, setDesktop] = useState(true)
  const roomsRef = useRef(rooms)
  const openRef = useRef(openWindows)
  const loadedMessagesRef = useRef(messagesByRoom)
  useEffect(() => {
    roomsRef.current = rooms
    openRef.current = openWindows
    loadedMessagesRef.current = messagesByRoom
    draftRoomsRef.current = draftRooms
  }, [draftRooms, messagesByRoom, openWindows, rooms])

  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)")
    const update = () => setDesktop(query.matches)
    update()
    query.addEventListener("change", update)
    return () => query.removeEventListener("change", update)
  }, [])

  const draftRoomsRef = useRef(draftRooms)
  const applyRooms = useCallback((next: ChatRoom[]) => {
    const isListed = (id: string) => next.some((room) => room.id === id)
    setRooms(next)
    setDraftRooms((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !isListed(id))))
    // 다른 탭에서 나간 방처럼 더는 내 방이 아닌 창은 닫는다.
    setOpenWindows((current) => current.filter((item) => isListed(item.id) || Boolean(draftRoomsRef.current[item.id])))
    setLoaded(true)
  }, [])

  const reloadRooms = useCallback(async () => {
    const next = await fetchChatRooms()
    if (next) applyRooms(next)
    return next
  }, [applyRooms])

  const fetchMessages = useCallback(async (roomId: string, before?: string) => {
    let query = createClient().from("chat_messages").select(MESSAGE_COLUMNS).eq("room_id", roomId)
    if (before) query = query.lt("created_at", before)
    const { data, error } = await query.order("created_at", { ascending: false }).limit(PAGE_SIZE)
    if (error) throw new Error("메시지를 불러오지 못했습니다.")
    const page = ((data || []) as ChatMessage[]).reverse()
    setMessagesByRoom((current) => ({ ...current, [roomId]: mergeChatMessages(current[roomId] || [], page) }))
    if (!before || page.length < PAGE_SIZE) setHasOlderByRoom((current) => ({ ...current, [roomId]: before ? false : page.length === PAGE_SIZE }))
  }, [])

  const patchRoom = useCallback((roomId: string, patch: (room: ChatRoom) => ChatRoom) => {
    setRooms((current) => current.map((room) => room.id === roomId ? patch(room) : room))
    setDraftRooms((current) => current[roomId] ? { ...current, [roomId]: patch(current[roomId]) } : current)
  }, [])

  const removeRoom = useCallback((roomId: string) => {
    setRooms((current) => current.filter((room) => room.id !== roomId))
    setDraftRooms((current) => {
      const next = { ...current }
      delete next[roomId]
      return next
    })
    setOpenWindows((current) => current.filter((item) => item.id !== roomId))
  }, [])

  const openRoom = useCallback((roomId: string) => {
    setOpenWindows((current) => {
      if (current.some((item) => item.id === roomId)) {
        return current.map((item) => item.id === roomId ? { ...item, minimized: false } : item)
      }
      return [{ id: roomId, minimized: false }, ...current].slice(0, desktop ? 2 : 1)
    })
    patchRoom(roomId, (room) => ({ ...room, unread_count: 0 }))
    if (!loadedMessagesRef.current[roomId]) {
      void fetchMessages(roomId).catch((error) => toast.error(error instanceof Error ? error.message : "메시지를 불러오지 못했습니다."))
    }
  }, [desktop, fetchMessages, patchRoom])

  useEffect(() => {
    const supabase = createClient()
    let active = true

    const onMessage = (message: ChatMessage) => {
      // 시스템 메시지(초대·나가기·이름 변경)는 방 정보가 바뀐 것이므로 목록을 새로 받는다.
      if (!message.sender_id || !roomsRef.current.some((room) => room.id === message.room_id)) {
        void reloadRooms()
      } else {
        const item = openRef.current.find((item) => item.id === message.room_id)
        const counts = Boolean(message.sender_id) && message.sender_id !== viewerId && (!item || item.minimized)
        setRooms((current) => {
          const target = current.find((room) => room.id === message.room_id)
          if (!target) return current
          const updated = { ...target, last_message: message, last_message_at: message.created_at, unread_count: target.unread_count + (counts ? 1 : 0) }
          return [updated, ...current.filter((room) => room.id !== message.room_id)]
        })
      }
      if (loadedMessagesRef.current[message.room_id]) {
        setMessagesByRoom((current) => ({ ...current, [message.room_id]: mergeChatMessages(current[message.room_id] || [], [message]) }))
      }
    }

    const onMemberUpdate = (row: MemberRow) => {
      if (row.left_at) {
        if (row.user_id === viewerId) removeRoom(row.room_id)
        else void reloadRooms()
        return
      }
      const room = roomsRef.current.find((item) => item.id === row.room_id)
      if (!room || !room.members.some((member) => member.id === row.user_id)) {
        void reloadRooms()
        return
      }
      if (!row.last_read_at) return
      const lastReadAt = row.last_read_at
      patchRoom(row.room_id, (room) => ({
        ...room,
        members: room.members.map((member): ChatMember => member.id === row.user_id ? { ...member, last_read_at: lastReadAt } : member),
      }))
    }

    const channel = supabase
      .channel(`chat-${viewerId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages" }, (payload) => onMessage(payload.new as ChatMessage))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "chat_members" }, (payload) => onMemberUpdate(payload.new as MemberRow))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_members" }, () => { void reloadRooms() })
      .subscribe((status, error) => {
        if (!active) return
        if (status === "SUBSCRIBED") {
          // Postgres Changes는 끊긴 동안의 이벤트를 다시 보내지 않는다.
          void reloadRooms()
          openRef.current.forEach((item) => { void fetchMessages(item.id).catch(() => undefined) })
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("chat realtime subscription failed", { status, error: error?.message })
        }
      })

    const handleVisibility = () => {
      if (document.visibilityState === "visible") void reloadRooms()
    }
    document.addEventListener("visibilitychange", handleVisibility)
    return () => {
      active = false
      document.removeEventListener("visibilitychange", handleVisibility)
      void supabase.removeChannel(channel)
    }
  }, [fetchMessages, patchRoom, reloadRooms, removeRoom, viewerId])

  const deepLinkRoomId = searchParams.get("chat")
  useEffect(() => {
    if (!deepLinkRoomId) return
    void fetchChatRooms().then((next) => {
      if (next) applyRooms(next)
      if (next?.some((room) => room.id === deepLinkRoomId)) openRoom(deepLinkRoomId)
      const params = new URLSearchParams(searchParams.toString())
      params.delete("chat")
      const query = params.toString()
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
    })
  }, [applyRooms, deepLinkRoomId, openRoom, pathname, router, searchParams])

  async function createRoom(friends: ChatFriend[], name: string | null) {
    const { data, error } = await createClient().rpc("create_chat_room", { member_ids: friends.map((friend) => friend.id), room_name: name })
    if (error) throw new Error(error.message)
    const roomId = data as string
    const next = await reloadRooms()
    if (!next?.some((room) => room.id === roomId)) {
      const now = new Date().toISOString()
      const toMember = (profile: ChatFriend): ChatMember => ({ ...profile, joined_at: now, last_read_at: now })
      const me: ChatMember = { id: viewerId, handle: "", nickname: "나", avatar_url: null, joined_at: now, last_read_at: now }
      setDraftRooms((current) => ({
        ...current,
        [roomId]: { id: roomId, name, is_group: false, last_message_at: null, last_message: null, unread_count: 0, members: [me, ...friends.map(toMember)] },
      }))
    }
    openRoom(roomId)
  }

  const totalUnread = rooms.reduce((sum, room) => sum + room.unread_count, 0)
  const roomById = (id: string) => rooms.find((room) => room.id === id) ?? draftRooms[id]

  const roomList = (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {loaded && rooms.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-muted-foreground">아직 대화가 없어요.<br />새 채팅으로 친구와 대화를 시작해 보세요.</p>
        ) : (
          <ul>
            {rooms.map((room) => (
              <li key={room.id}>
                <button
                  type="button"
                  onClick={() => openRoom(room.id)}
                  className={cn(
                    "flex w-full items-center gap-2 px-3 py-2 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:bg-muted/60",
                    openWindows.some((item) => item.id === room.id && !item.minimized) && "bg-muted/60",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{chatRoomTitle(room, viewerId)}</span>
                    <span className="block truncate text-xs text-muted-foreground">{room.last_message?.body || "새 채팅방"}</span>
                  </span>
                  {room.unread_count > 0 && (
                    <span className="rounded-full bg-primary px-1.5 text-[11px] font-semibold leading-[18px] text-primary-foreground">{badge(room.unread_count)}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="border-t p-2">
        <Button type="button" variant="outline" size="sm" className="w-full" onClick={() => setNewChatOpen(true)}>
          <Plus />새 채팅
        </Button>
      </div>
    </div>
  )

  const windows = (desktop ? openWindows : openWindows.slice(0, 1)).map((item) => {
    const room = roomById(item.id)
    if (!room) return null
    return (
      <ChatWindow
        key={room.id}
        room={room}
        viewerId={viewerId}
        messages={messagesByRoom[room.id] || []}
        hasOlder={hasOlderByRoom[room.id] ?? false}
        minimized={item.minimized}
        mobile={!desktop}
        onToggle={() => {
          setOpenWindows((current) => current.map((item) => item.id === room.id ? { ...item, minimized: !item.minimized } : item))
          if (item.minimized) patchRoom(room.id, (current) => ({ ...current, unread_count: 0 }))
        }}
        onClose={() => setOpenWindows((current) => current.filter((item) => item.id !== room.id))}
        onLoadOlder={() => fetchMessages(room.id, messagesByRoom[room.id]?.[0]?.created_at)}
        onSent={(message) => setMessagesByRoom((current) => ({ ...current, [room.id]: mergeChatMessages(current[room.id] || [], [message]) }))}
        onLeft={() => removeRoom(room.id)}
      />
    )
  })

  const dialog = (
    <NewChatDialog
      open={newChatOpen}
      onOpenChange={setNewChatOpen}
      title="새 채팅"
      submitLabel="채팅 시작"
      showNameField
      onSubmit={createRoom}
    />
  )

  if (!desktop) {
    return (
      <>
        {collapsed ? (
          <Button
            type="button"
            size="icon-lg"
            className="fixed bottom-4 right-4 z-40 rounded-full shadow-lg"
            onClick={() => setCollapsed(false)}
            aria-label={totalUnread > 0 ? `채팅 열기, 안 읽은 메시지 ${totalUnread}개` : "채팅 열기"}
          >
            <MessageCircle className="size-5" />
            {totalUnread > 0 && (
              <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-destructive px-1 text-[11px] font-semibold leading-5 text-white ring-2 ring-background">{badge(totalUnread)}</span>
            )}
          </Button>
        ) : (
          <section aria-label="채팅" className="fixed inset-x-0 bottom-0 z-40 flex h-[70dvh] flex-col rounded-t-3xl border border-b-0 bg-card shadow-2xl">
            <header className="flex items-center gap-2 border-b px-4 py-3">
              <MessageCircle className="size-4" />
              <span className="flex-1 text-sm font-semibold">채팅</span>
              <Button type="button" variant="ghost" size="icon-xs" onClick={() => setCollapsed(true)} aria-label="채팅 닫기"><X /></Button>
            </header>
            {roomList}
          </section>
        )}
        {windows}
        {dialog}
      </>
    )
  }

  return (
    <div className="pointer-events-none fixed bottom-0 right-4 z-40 flex items-end gap-2">
      {[...windows].reverse()}
      <section aria-label="채팅" className={cn("pointer-events-auto flex w-64 flex-col rounded-t-2xl border border-b-0 bg-card shadow-lg", !collapsed && "h-[26rem]")}>
        <button
          type="button"
          onClick={() => setCollapsed((value) => !value)}
          aria-expanded={!collapsed}
          className={cn("flex items-center gap-2 px-3 py-2.5 text-left outline-none", !collapsed && "border-b")}
        >
          <MessageCircle className="size-4" />
          <span className="flex-1 text-sm font-semibold">채팅</span>
          {totalUnread > 0 && (
            <span className="rounded-full bg-primary px-1.5 text-[11px] font-semibold leading-[18px] text-primary-foreground">{badge(totalUnread)}</span>
          )}
          {collapsed ? <ChevronUp className="size-4 text-muted-foreground" /> : <ChevronDown className="size-4 text-muted-foreground" />}
        </button>
        {!collapsed && roomList}
      </section>
      {dialog}
    </div>
  )
}
