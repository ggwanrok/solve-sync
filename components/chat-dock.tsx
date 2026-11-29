"use client"

import { MessageCircle, Plus, X } from "lucide-react"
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
const DEGRADED_SYNC_INTERVAL_MS = 15_000
const FRESH_HIGHLIGHT_MS = 2_000
const WINDOW_SLIDE_MS = 220
const MESSAGE_COLUMNS = "id,room_id,sender_id,body,created_at"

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
  // 대화창은 하나만 띄운다. windowShown이 false면 목록 뒤로 들어가는 중이거나 닫힌 상태다.
  const [activeId, setActiveId] = useState<string | null>(null)
  const [windowShown, setWindowShown] = useState(false)
  const [panelOpen, setPanelOpen] = useState(false)
  const [newChatOpen, setNewChatOpen] = useState(false)
  const [desktop, setDesktop] = useState(true)
  // 목록에 새로 들어온 방은 잠깐 미끄러져 들어오며 강조한다.
  const [freshIds, setFreshIds] = useState<string[]>([])
  const roomsRef = useRef(rooms)
  const activeRef = useRef({ id: activeId, shown: windowShown })
  const panelOpenRef = useRef(panelOpen)
  const slideTimerRef = useRef<number | undefined>(undefined)
  const loadedMessagesRef = useRef(messagesByRoom)
  useEffect(() => {
    roomsRef.current = rooms
    activeRef.current = { id: activeId, shown: windowShown }
    panelOpenRef.current = panelOpen
    loadedMessagesRef.current = messagesByRoom
    draftRoomsRef.current = draftRooms
  }, [activeId, draftRooms, messagesByRoom, panelOpen, rooms, windowShown])

  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)")
    const update = () => setDesktop(query.matches)
    update()
    query.addEventListener("change", update)
    return () => query.removeEventListener("change", update)
  }, [])

  const draftRoomsRef = useRef(draftRooms)

  const closeWindow = useCallback(() => {
    window.clearTimeout(slideTimerRef.current)
    activeRef.current = { ...activeRef.current, shown: false }
    setWindowShown(false)
    slideTimerRef.current = window.setTimeout(() => setActiveId(null), WINDOW_SLIDE_MS)
  }, [])
  const markFresh = useCallback((ids: string[]) => {
    if (ids.length === 0) return
    setFreshIds((current) => [...new Set([...current, ...ids])])
    window.setTimeout(() => setFreshIds((current) => current.filter((id) => !ids.includes(id))), FRESH_HIGHLIGHT_MS)
  }, [])

  const loadedRef = useRef(false)
  const applyRooms = useCallback((next: ChatRoom[]) => {
    const isListed = (id: string) => next.some((room) => room.id === id)
    if (loadedRef.current) {
      const known = new Set([...roomsRef.current.map((room) => room.id), ...Object.keys(draftRoomsRef.current)])
      markFresh(next.filter((room) => !known.has(room.id)).map((room) => room.id))
    }
    loadedRef.current = true
    setRooms(next)
    setDraftRooms((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !isListed(id))))
    // 다른 탭에서 나간 방처럼 더는 내 방이 아닌 창은 닫는다.
    const activeRoomId = activeRef.current.id
    if (activeRoomId && !isListed(activeRoomId) && !draftRoomsRef.current[activeRoomId]) closeWindow()
    setLoaded(true)
  }, [closeWindow, markFresh])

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
    if (activeRef.current.id === roomId) closeWindow()
  }, [closeWindow])

  const openRoom = useCallback((roomId: string) => {
    const current = activeRef.current
    setPanelOpen(true)
    if (current.id === roomId && current.shown) return
    window.clearTimeout(slideTimerRef.current)
    const reveal = () => {
      activeRef.current = { id: roomId, shown: true }
      setActiveId(roomId)
      // 숨김 위치에서 한 프레임 그린 뒤 꺼내야 트랜지션이 보인다.
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => setWindowShown(true)))
    }
    if (current.id && current.shown) {
      // 다른 방이 열려 있으면 먼저 목록 뒤로 넣고 새 방을 꺼낸다.
      activeRef.current = { ...current, shown: false }
      setWindowShown(false)
      slideTimerRef.current = window.setTimeout(reveal, WINDOW_SLIDE_MS)
    } else {
      reveal()
    }
    patchRoom(roomId, (room) => ({ ...room, unread_count: 0 }))
    if (!loadedMessagesRef.current[roomId]) {
      void fetchMessages(roomId).catch((error) => toast.error(error instanceof Error ? error.message : "메시지를 불러오지 못했습니다."))
    }
  }, [fetchMessages, patchRoom])

  useEffect(() => {
    const supabase = createClient()
    let active = true
    let healthy = false

    const onMessage = (message: ChatMessage) => {
      // 시스템 메시지(초대·나가기·이름 변경)는 방 정보가 바뀐 것이므로 목록을 새로 받는다.
      if (!message.sender_id || !roomsRef.current.some((room) => room.id === message.room_id)) {
        void reloadRooms()
      } else {
        const viewing = activeRef.current.id === message.room_id && activeRef.current.shown && panelOpenRef.current
        const counts = Boolean(message.sender_id) && message.sender_id !== viewerId && !viewing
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
        console.info("chat realtime status changed", { status, error: error?.message })
        healthy = status === "SUBSCRIBED"
        if (status === "SUBSCRIBED") {
          // Postgres Changes는 끊긴 동안의 이벤트를 다시 보내지 않는다.
          void reloadRooms()
          if (activeRef.current.id) void fetchMessages(activeRef.current.id).catch(() => undefined)
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("chat realtime subscription failed", { status, error: error?.message })
        }
      })

    const handleVisibility = () => {
      if (document.visibilityState === "visible") void reloadRooms()
    }
    // 실시간 연결이 안 될 때도 목록과 열린 대화가 멈추지 않게 주기적으로 맞춘다.
    const fallbackSync = window.setInterval(() => {
      if (healthy || document.visibilityState !== "visible") return
      void reloadRooms()
      if (activeRef.current.id) void fetchMessages(activeRef.current.id).catch(() => undefined)
    }, DEGRADED_SYNC_INTERVAL_MS)
    document.addEventListener("visibilitychange", handleVisibility)
    return () => {
      active = false
      window.clearInterval(fallbackSync)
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
      markFresh([roomId])
    }
    openRoom(roomId)
  }

  // 내가 보낸 메시지는 실시간 이벤트를 기다리지 않고 바로 목록에 반영한다.
  function recordSentMessage(message: ChatMessage) {
    setMessagesByRoom((current) => ({ ...current, [message.room_id]: mergeChatMessages(current[message.room_id] || [], [message]) }))
    const source = rooms.find((room) => room.id === message.room_id) ?? draftRooms[message.room_id]
    if (!source) return
    const updated = { ...source, last_message: message, last_message_at: message.created_at }
    setRooms((current) => [updated, ...current.filter((room) => room.id !== message.room_id)])
    setDraftRooms((current) => {
      if (!current[message.room_id]) return current
      const next = { ...current }
      delete next[message.room_id]
      return next
    })
  }

  const listedRooms = [...Object.values(draftRooms).filter((draft) => !rooms.some((room) => room.id === draft.id)), ...rooms]
  const totalUnread = rooms.reduce((sum, room) => sum + room.unread_count, 0)
  const roomById = (id: string) => rooms.find((room) => room.id === id) ?? draftRooms[id]

  const roomList = (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {loaded && listedRooms.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-muted-foreground">아직 대화가 없어요.<br />새 채팅으로 친구와 대화를 시작해 보세요.</p>
        ) : (
          <ul>
            {listedRooms.map((room) => (
              <li
                key={room.id}
                className={cn(freshIds.includes(room.id) && "animate-in fade-in slide-in-from-top-2 bg-primary/10 duration-300 motion-reduce:animate-none")}
              >
                <button
                  type="button"
                  onClick={() => openRoom(room.id)}
                  className={cn(
                    "flex w-full items-center gap-2 px-3 py-2 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:bg-muted/60",
                    activeId === room.id && windowShown && "bg-muted/60",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{chatRoomTitle(room, viewerId)}</span>
                    <span className="block truncate text-xs text-muted-foreground">{room.last_message?.body || "첫 메시지를 보내보세요"}</span>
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

  const activeRoom = activeId ? roomById(activeId) : undefined
  const chatWindow = activeRoom && (
    <div
      inert={!windowShown}
      className={cn(
        "bg-card motion-reduce:transition-none",
        desktop
          // 목록 카드와 폭이 같아야 뒤로 들어갔을 때 삐져나오지 않는다.
          ? "relative z-0 h-[28rem] w-80 overflow-hidden rounded-2xl border shadow-xl"
          : "fixed inset-0 z-50",
        windowShown
          ? "pointer-events-auto translate-x-0 opacity-100 [transition:translate_260ms_cubic-bezier(0.2,0.8,0.2,1)]"
          // 닫힐 때는 불투명한 채로 목록 뒤로 빨려 들어간 다음에 사라진다.
          : cn(
            "pointer-events-none opacity-0 [transition:translate_220ms_cubic-bezier(0.4,0,1,1),opacity_40ms_linear_180ms]",
            desktop ? "translate-x-[calc(100%+0.75rem)]" : "translate-x-full",
          ),
      )}
    >
      <ChatWindow
        key={activeRoom.id}
        room={activeRoom}
        viewerId={viewerId}
        messages={messagesByRoom[activeRoom.id] || []}
        hasOlder={hasOlderByRoom[activeRoom.id] ?? false}
        visible={windowShown && panelOpen}
        onClose={closeWindow}
        onLoadOlder={() => fetchMessages(activeRoom.id, messagesByRoom[activeRoom.id]?.[0]?.created_at)}
        onSent={recordSentMessage}
        onLeft={() => removeRoom(activeRoom.id)}
      />
    </div>
  )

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

  // 최소화는 목록과 대화창을 한 덩어리로 접는다. 다시 열면 보던 대화창이 그대로 돌아온다.
  function togglePanel() {
    if (!panelOpen && activeRef.current.id && activeRef.current.shown) {
      const roomId = activeRef.current.id
      patchRoom(roomId, (room) => ({ ...room, unread_count: 0 }))
    }
    setPanelOpen(!panelOpen)
  }

  const collapseMotion = panelOpen
    ? "translate-y-0 scale-100 opacity-100"
    : "pointer-events-none translate-y-3 scale-95 opacity-0"

  const panel = (
    <section
      aria-label="채팅 목록"
      inert={!desktop && !panelOpen}
      className={cn(
        "pointer-events-auto flex flex-col overflow-hidden rounded-2xl border bg-card shadow-xl",
        desktop
          ? "relative z-10 h-[28rem] w-80"
          : cn("fixed inset-x-4 bottom-20 z-40 h-[70dvh] origin-bottom-right transition duration-200 ease-out motion-reduce:transition-none", collapseMotion),
      )}
    >
      <header className="flex items-center gap-2 border-b px-4 py-3">
        <MessageCircle className="size-4" />
        <h2 className="flex-1 text-sm font-semibold">채팅</h2>
      </header>
      {roomList}
    </section>
  )

  return (
    <>
      {desktop ? (
        <div
          inert={!panelOpen}
          className={cn(
            "pointer-events-none fixed bottom-20 right-4 z-40 flex origin-bottom-right items-end gap-3 transition duration-200 ease-out motion-reduce:transition-none",
            collapseMotion,
          )}
        >
          {chatWindow}
          {panel}
        </div>
      ) : (
        <>
          {panel}
          {chatWindow}
        </>
      )}
      <Button
        type="button"
        size="icon-lg"
        className="fixed bottom-4 right-4 z-40 rounded-full shadow-lg"
        onClick={togglePanel}
        aria-expanded={panelOpen}
        aria-label={panelOpen ? "채팅 닫기" : totalUnread > 0 ? `채팅 열기, 안 읽은 메시지 ${totalUnread}개` : "채팅 열기"}
      >
        {panelOpen ? <X className="size-5" /> : <MessageCircle className="size-5" />}
        {!panelOpen && totalUnread > 0 && (
          <span
            key={totalUnread}
            className="absolute -right-0.5 -top-0.5 min-w-5 animate-in zoom-in-50 rounded-full bg-destructive px-1 text-[11px] font-semibold leading-5 text-white ring-2 ring-background duration-200 motion-reduce:animate-none"
          >
            {badge(totalUnread)}
          </span>
        )}
      </Button>
      {dialog}
    </>
  )
}
