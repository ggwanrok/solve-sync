"use client"

import { ExternalLink, MessageCircle, Plus, X } from "lucide-react"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { ChatWindow } from "@/components/chat-window"
import { NewChatDialog, type ChatFriend } from "@/components/new-chat-dialog"
import { StudyLounge, type LoungeProfile } from "@/components/study-lounge"
import { Button } from "@/components/ui/button"
import { chatRoomTitle, mergeChatMessages, type ChatMember, type ChatMessage, type ChatRoom } from "@/lib/chat"
import { onOpenChat } from "@/lib/open-chat"
import { cn } from "@/lib/utils"
import { createClient } from "@/utils/supabase/client"
import { CountBadge } from "@/components/count-badge"

const PAGE_SIZE = 50
const DEGRADED_SYNC_INTERVAL_MS = 15_000
const FRESH_HIGHLIGHT_MS = 2_000
// --dur-move(200ms)와 같아야 닫히는 전환이 끝난 뒤에 다음 방을 꺼낸다.
const WINDOW_SLIDE_MS = 200
const MESSAGE_COLUMNS = "id,room_id,sender_id,body,created_at"

type MemberRow = { room_id: string; user_id: string; joined_at?: string; last_read_at?: string; left_at?: string | null }

type WindowKind = "chat" | "lounge"
type LoungeComment = { id: string; study_id?: string; author_id: string; message: string; created_at: string }
type LoungeSummary = {
  id: string
  name: string
  emoji: string
  last_comment: LoungeComment | null
  unread_count: number
  members: { id: string; handle: string; nickname: string; avatar_url: string | null }[] | null
}

async function fetchLounges() {
  const { data, error } = await createClient().rpc("get_study_lounges")
  if (error) {
    console.error("study lounges load failed", { message: error.message })
    return null
  }
  return (data || []) as LoungeSummary[]
}

async function fetchChatRooms() {
  const { data, error } = await createClient().rpc("get_chat_rooms")
  if (error) {
    console.error("chat rooms load failed", { message: error.message })
    return null
  }
  return (data || []) as ChatRoom[]
}

export function ChatDock({ viewerId }: { viewerId: string }) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [rooms, setRooms] = useState<ChatRoom[]>([])
  const [loaded, setLoaded] = useState(false)
  // 1:1 방은 첫 메시지 전까지 목록에 없으므로 열려 있는 동안만 여기 보관한다.
  const [draftRooms, setDraftRooms] = useState<Record<string, ChatRoom>>({})
  const [messagesByRoom, setMessagesByRoom] = useState<Record<string, ChatMessage[]>>({})
  const [messageLoadFailed, setMessageLoadFailed] = useState<Record<string, boolean>>({})
  const [hasOlderByRoom, setHasOlderByRoom] = useState<Record<string, boolean>>({})
  // 대화창은 하나만 띄운다. windowShown이 false면 목록 뒤로 들어가는 중이거나 닫힌 상태다.
  const [activeId, setActiveId] = useState<string | null>(null)
  const [activeKind, setActiveKind] = useState<WindowKind>("chat")
  const [tab, setTab] = useState<WindowKind>("chat")
  const [lounges, setLounges] = useState<LoungeSummary[] | null>(null)
  // 처음 목록을 못 받았으면 빈 목록 대신 실패와 다시 시도를 보여 준다.
  const [roomsFailed, setRoomsFailed] = useState(false)
  const [loungesFailed, setLoungesFailed] = useState(false)
  const panelRef = useRef<HTMLElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const [windowShown, setWindowShown] = useState(false)
  const [panelOpen, setPanelOpen] = useState(false)
  const [newChatOpen, setNewChatOpen] = useState(false)
  const [desktop, setDesktop] = useState(true)
  // 다른 브라우저 탭에 가 있으면 대화창이 열려 있어도 본 것이 아니다(읽음 처리, 안 읽음 수).
  const [pageVisible, setPageVisible] = useState(true)
  // 목록에 새로 들어온 방은 잠깐 미끄러져 들어오며 강조한다.
  const [freshIds, setFreshIds] = useState<string[]>([])
  const roomsRef = useRef(rooms)
  const activeRef = useRef({ id: activeId, shown: windowShown, kind: activeKind })
  const loungesRef = useRef(lounges)
  const pathnameRef = useRef(pathname)
  const panelOpenRef = useRef(panelOpen)
  const slideTimerRef = useRef<number | undefined>(undefined)
  const loadedMessagesRef = useRef(messagesByRoom)
  useEffect(() => {
    roomsRef.current = rooms
    activeRef.current = { id: activeId, shown: windowShown, kind: activeKind }
    loungesRef.current = lounges
    pathnameRef.current = pathname
    panelOpenRef.current = panelOpen
    loadedMessagesRef.current = messagesByRoom
    draftRoomsRef.current = draftRooms
  }, [activeId, activeKind, draftRooms, lounges, messagesByRoom, panelOpen, pathname, rooms, windowShown])

  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)")
    const update = () => setDesktop(query.matches)
    update()
    query.addEventListener("change", update)
    return () => query.removeEventListener("change", update)
  }, [])

  const draftRoomsRef = useRef(draftRooms)
  const windowRef = useRef<HTMLDivElement>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)

  // 대화창이 열리면 키보드 포커스를 대화창으로(데스크톱은 바로 입력칸, 휴대폰은 키보드가 튀어나오지 않게 창 자체로) 옮기고,
  // 닫히면 열기 전에 있던 곳(목록의 방 등)으로 돌려준다. 닫힌 창은 inert라 포커스가 body로 빠진 상태다.
  useEffect(() => {
    const node = windowRef.current
    if (!node) return
    if (windowShown) {
      if (!node.contains(document.activeElement)) returnFocusRef.current = document.activeElement as HTMLElement | null
      const input = desktop ? node.querySelector<HTMLElement>("input:not([type=hidden]):not(:disabled), textarea:not(:disabled)") : null
      ;(input ?? node).focus({ preventScroll: true })
    } else if (document.activeElement === document.body || node.contains(document.activeElement)) {
      const target = returnFocusRef.current
      returnFocusRef.current = null
      if (target?.isConnected) target.focus({ preventScroll: true })
    }
  }, [windowShown, activeId, desktop])

  const closeWindow = useCallback(() => {
    window.clearTimeout(slideTimerRef.current)
    activeRef.current = { ...activeRef.current, shown: false }
    setWindowShown(false)
    slideTimerRef.current = window.setTimeout(() => setActiveId(null), WINDOW_SLIDE_MS)
  }, [])
  // Esc: 대화창 안이면 대화창을, 목록 안이면 목록을 닫는다. 메뉴·대화상자는 밖(포털)에 그려져 여기서 닫지 않는다.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return
      const focused = document.activeElement
      if (windowShown && windowRef.current?.contains(focused)) {
        closeWindow()
      } else if (panelOpen && (panelRef.current?.contains(focused) || focused === toggleRef.current)) {
        setPanelOpen(false)
        toggleRef.current?.focus()
      }
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [closeWindow, panelOpen, windowShown])

  // 채팅 바깥을 누르면 목록과 대화창을 함께 접는다(다시 열면 보던 대화와 쓰던 글이 그대로다).
  // 메뉴·대화상자·토스트는 앱 틀 밖(포털)에 그려지므로 바깥으로 치지 않는다.
  // capture: 누른 것이 "대화하기"라면 먼저 접고 나서 그 버튼이 다시 열게 한다.
  useEffect(() => {
    if (!panelOpen) return
    function onClick(event: MouseEvent) {
      const target = event.target as Node
      const inChat = [toggleRef, panelRef, windowRef].some((ref) => ref.current?.contains(target))
      if (!inChat && toggleRef.current?.parentElement?.contains(target)) setPanelOpen(false)
    }
    document.addEventListener("click", onClick, true)
    return () => document.removeEventListener("click", onClick, true)
  }, [panelOpen])

  // 휴대폰에서 채팅 안의 링크(라운지 "스터디룸으로 이동" 등)로 다른 화면에 가면 화면을 덮은 목록과 대화창을 닫는다.
  // 링크 이동과 겹치지 않게, 이때는 쌓아 둔 대화창 기록을 걷어 내지(history.back) 않는다.
  const keepHistoryRef = useRef(false)
  const closeForNavigation = useCallback(() => {
    if (desktop) return
    keepHistoryRef.current = true
    setPanelOpen(false)
    closeWindow()
  }, [closeWindow, desktop])

  // 휴대폰에서 화면을 덮는 대화창은 뒤로 가기로 닫는다. 같은 주소의 기록을 하나 쌓아 두고, X로 닫으면 그 기록을 걷어 낸다.
  useEffect(() => {
    if (desktop || !windowShown) return
    // 메모 보호 기록 표시(__leaveGuard)는 옮겨 오지 않는다(lib/leave-guard.ts가 이 기록을 자기 것으로 착각하지 않게).
    const { __leaveGuard: _leaveGuard, ...currentState } = window.history.state ?? {}
    window.history.pushState({ ...currentState, __chatWindow: true }, "")
    const onPop = () => closeWindow()
    window.addEventListener("popstate", onPop)
    return () => {
      window.removeEventListener("popstate", onPop)
      if (keepHistoryRef.current) {
        keepHistoryRef.current = false
        return
      }
      if (window.history.state?.__chatWindow) window.history.back()
    }
  }, [closeWindow, desktop, windowShown])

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
    const activeRoomId = activeRef.current.kind === "chat" ? activeRef.current.id : null
    if (activeRoomId && !isListed(activeRoomId) && !draftRoomsRef.current[activeRoomId]) closeWindow()
    setLoaded(true)
  }, [closeWindow, markFresh])

  const reloadRooms = useCallback(async () => {
    const next = await fetchChatRooms()
    if (next) {
      applyRooms(next)
      setRoomsFailed(false)
    }
    return next
  }, [applyRooms])

  const fetchMessages = useCallback(async (roomId: string, before?: string) => {
    let query = createClient().from("chat_messages").select(MESSAGE_COLUMNS).eq("room_id", roomId)
    if (before) query = query.lt("created_at", before)
    const { data, error } = await query.order("created_at", { ascending: false }).limit(PAGE_SIZE)
    if (error) {
      if (!before) setMessageLoadFailed((current) => ({ ...current, [roomId]: true }))
      throw new Error("메시지를 불러오지 못했어요.")
    }
    const page = ((data || []) as ChatMessage[]).reverse()
    setMessageLoadFailed((current) => current[roomId] ? { ...current, [roomId]: false } : current)
    setMessagesByRoom((current) => ({ ...current, [roomId]: mergeChatMessages(current[roomId] || [], page) }))
    if (!before || page.length < PAGE_SIZE) setHasOlderByRoom((current) => ({ ...current, [roomId]: before ? false : page.length === PAGE_SIZE }))
  }, [])

  const patchRoom = useCallback((roomId: string, patch: (room: ChatRoom) => ChatRoom) => {
    setRooms((current) => current.map((room) => room.id === roomId ? patch(room) : room))
    setDraftRooms((current) => current[roomId] ? { ...current, [roomId]: patch(current[roomId]) } : current)
  }, [])

  useEffect(() => {
    const update = () => {
      const visible = document.visibilityState === "visible"
      setPageVisible(visible)
      const active = activeRef.current
      if (visible && active.kind === "chat" && active.id && active.shown && panelOpenRef.current) {
        patchRoom(active.id, (room) => ({ ...room, unread_count: 0 }))
      }
    }
    document.addEventListener("visibilitychange", update)
    return () => document.removeEventListener("visibilitychange", update)
  }, [patchRoom])

  const removeRoom = useCallback((roomId: string) => {
    setRooms((current) => current.filter((room) => room.id !== roomId))
    setDraftRooms((current) => {
      const next = { ...current }
      delete next[roomId]
      return next
    })
    if (activeRef.current.id === roomId) closeWindow()
  }, [closeWindow])

  const showWindow = useCallback((kind: WindowKind, targetId: string) => {
    const current = activeRef.current
    setPanelOpen(true)
    if (current.id === targetId && current.shown) return
    window.clearTimeout(slideTimerRef.current)
    const reveal = () => {
      activeRef.current = { id: targetId, shown: true, kind }
      setActiveKind(kind)
      setActiveId(targetId)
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
  }, [])

  const reloadLounges = useCallback(async () => {
    const next = await fetchLounges()
    if (next) {
      setLounges(next)
      setLoungesFailed(false)
    }
  }, [])

  const openLounge = useCallback((studyId: string) => {
    showWindow("lounge", studyId)
    setLounges((current) => current?.map((lounge) => lounge.id === studyId ? { ...lounge, unread_count: 0 } : lounge) ?? current)
  }, [showWindow])

  // 실패는 대화창 안에 "다시 시도"로 보여 주므로 토스트를 따로 띄우지 않는다.
  const loadRoomMessages = useCallback((roomId: string) => {
    setMessageLoadFailed((current) => current[roomId] ? { ...current, [roomId]: false } : current)
    void fetchMessages(roomId).catch(() => undefined)
  }, [fetchMessages])

  const openRoom = useCallback((roomId: string) => {
    showWindow("chat", roomId)
    patchRoom(roomId, (room) => ({ ...room, unread_count: 0 }))
    if (!loadedMessagesRef.current[roomId]) loadRoomMessages(roomId)
  }, [loadRoomMessages, patchRoom, showWindow])


  useEffect(() => {
    const supabase = createClient()
    let active = true
    let healthy = false
    // 실시간 연결과 상관없이 처음 목록은 바로 불러온다.
    void fetchChatRooms().then((next) => {
      if (!active) return
      if (next) applyRooms(next)
      else setRoomsFailed(true)
    })
    void fetchLounges().then((next) => {
      if (!active) return
      if (next) setLounges(next)
      else setLoungesFailed(true)
    })

    const onMessage = (message: ChatMessage) => {
      // 시스템 메시지(초대·나가기·이름 변경)는 방 정보가 바뀐 것이므로 목록을 새로 받는다.
      if (!message.sender_id || !roomsRef.current.some((room) => room.id === message.room_id)) {
        void reloadRooms()
      } else {
        const viewing = activeRef.current.id === message.room_id && activeRef.current.shown && panelOpenRef.current && document.visibilityState === "visible"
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

    const onLoungeComment = (comment: LoungeComment & { study_id: string }) => {
      const known = loungesRef.current?.some((lounge) => lounge.id === comment.study_id)
      if (!known) {
        void reloadLounges()
        return
      }
      const viewing = (activeRef.current.kind === "lounge" && activeRef.current.id === comment.study_id && activeRef.current.shown && panelOpenRef.current)
        || pathnameRef.current === `/study/${comment.study_id}`
      const counts = comment.author_id !== viewerId && !viewing
      setLounges((current) => {
        const target = current?.find((lounge) => lounge.id === comment.study_id)
        if (!current || !target) return current
        const updated = { ...target, last_comment: comment, unread_count: target.unread_count + (counts ? 1 : 0) }
        return [updated, ...current.filter((lounge) => lounge.id !== comment.study_id)]
      })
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
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "study_comments" }, (payload) => onLoungeComment(payload.new as LoungeComment & { study_id: string }))
      .subscribe((status, error) => {
        if (!active) return
        console.info("chat realtime status changed", { status, error: error?.message })
        healthy = status === "SUBSCRIBED"
        if (status === "SUBSCRIBED") {
          // Postgres Changes는 끊긴 동안의 이벤트를 다시 보내지 않는다.
          void reloadRooms()
          void reloadLounges()
          if (activeRef.current.id) void fetchMessages(activeRef.current.id).catch(() => undefined)
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("chat realtime subscription failed", { status, error: error?.message })
        }
      })

    const handleVisibility = () => {
      if (document.visibilityState !== "visible") return
      void reloadRooms()
      void reloadLounges()
    }
    // 실시간 연결이 안 될 때도 목록과 열린 대화가 멈추지 않게 주기적으로 맞춘다.
    const fallbackSync = window.setInterval(() => {
      if (healthy || document.visibilityState !== "visible") return
      void reloadRooms()
      void reloadLounges()
      if (activeRef.current.id) void fetchMessages(activeRef.current.id).catch(() => undefined)
    }, DEGRADED_SYNC_INTERVAL_MS)
    document.addEventListener("visibilitychange", handleVisibility)
    return () => {
      active = false
      window.clearInterval(fallbackSync)
      document.removeEventListener("visibilitychange", handleVisibility)
      void supabase.removeChannel(channel)
    }
  }, [applyRooms, fetchMessages, patchRoom, reloadLounges, reloadRooms, removeRoom, viewerId])

  const deepLinkRoomId = searchParams.get("chat")
  useEffect(() => {
    if (!deepLinkRoomId) return
    void fetchChatRooms().then((next) => {
      // 주소의 ?chat=을 먼저 지운 뒤 방을 연다. Next 라우터의 replace는 늦게 끝나 휴대폰 대화창 기록을 덮어쓰고,
      // 그러면 뒤로 가기가 ?chat= 주소로 돌아가 방이 다시 열린다. 브라우저 기록 API는 바로 적용되고 Next도 따라간다.
      const params = new URLSearchParams(searchParams.toString())
      params.delete("chat")
      const query = params.toString()
      window.history.replaceState(window.history.state, "", query ? `${pathname}?${query}` : pathname)
      if (next) applyRooms(next)
      if (next?.some((room) => room.id === deepLinkRoomId)) openRoom(deepLinkRoomId)
    })
  }, [applyRooms, deepLinkRoomId, openRoom, pathname, searchParams])

  const createRoom = useCallback(async (friends: ChatFriend[], name: string | null) => {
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
  }, [markFresh, openRoom, reloadRooms, viewerId])

  useEffect(() => onOpenChat((friend) => {
    void createRoom([friend], null).catch((error) => toast.error(error instanceof Error ? error.message : "대화를 열지 못했어요."))
  }), [createRoom])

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
  const chatUnread = rooms.reduce((sum, room) => sum + room.unread_count, 0)
  const loungeUnread = (lounges || []).reduce((sum, lounge) => sum + lounge.unread_count, 0)
  const totalUnread = chatUnread + loungeUnread
  const roomById = (id: string) => rooms.find((room) => room.id === id) ?? draftRooms[id]

  const roomList = (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!loaded && roomsFailed ? (
          <div role="alert" className="flex flex-col items-center gap-3 px-5 py-10 text-center text-sm text-muted-foreground">
            대화 목록을 불러오지 못했어요.
            <Button type="button" variant="outline" size="sm" onClick={() => void reloadRooms()}>다시 시도</Button>
          </div>
        ) : !loaded ? (
          <p className="loading-delayed px-5 py-10 text-center text-sm text-muted-foreground">불러오는 중</p>
        ) : listedRooms.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-muted-foreground">아직 대화가 없어요.<br />새 채팅으로 친구와 대화를 시작해 보세요.</p>
        ) : (
          <ul>
            {listedRooms.map((room) => (
              <li
                key={room.id}
                className={cn(freshIds.includes(room.id) && "animate-in fade-in slide-in-from-top-2 bg-primary/10 duration-200 ease-app motion-reduce:animate-none")}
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
                    <span className="block truncate text-xs text-muted-foreground">{room.last_message?.body || "첫 메시지를 보내 보세요"}</span>
                  </span>
                  {room.unread_count > 0 && (
                    <CountBadge count={room.unread_count} />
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

  const loungeList = (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {lounges === null && loungesFailed ? (
        <div role="alert" className="flex flex-col items-center gap-3 px-5 py-10 text-center text-sm text-muted-foreground">
          라운지 목록을 불러오지 못했어요.
          <Button type="button" variant="outline" size="sm" onClick={() => void reloadLounges()}>다시 시도</Button>
        </div>
      ) : lounges === null ? (
        <p className="loading-delayed px-5 py-10 text-center text-sm text-muted-foreground">불러오는 중</p>
      ) : lounges.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-muted-foreground">
          참여 중인 스터디룸이 없어요.<br />
          <Link href="/study" className="text-primary underline-offset-4 hover:underline" onClick={closeForNavigation}>스터디룸 둘러보기</Link>
        </p>
      ) : (
        <ul>
          {(lounges || []).map((lounge) => {
            const author = lounge.members?.find((member) => member.id === lounge.last_comment?.author_id)
            const authorName = lounge.last_comment?.author_id === viewerId ? "나" : author?.nickname || author?.handle || "멤버"
            return (
              <li key={lounge.id}>
                <button
                  type="button"
                  onClick={() => openLounge(lounge.id)}
                  className={cn(
                    "flex w-full items-center gap-2.5 px-3 py-2 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:bg-muted/60",
                    activeKind === "lounge" && activeId === lounge.id && windowShown && "bg-muted/60",
                  )}
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-muted text-base" aria-hidden="true">{lounge.emoji}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{lounge.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {lounge.last_comment ? `${authorName}: ${lounge.last_comment.message}` : "아직 메시지가 없어요"}
                    </span>
                  </span>
                  {lounge.unread_count > 0 && (
                    <CountBadge count={lounge.unread_count} />
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )

  const activeRoom = activeKind === "chat" && activeId ? roomById(activeId) : undefined
  const activeLounge = activeKind === "lounge" && activeId ? lounges?.find((lounge) => lounge.id === activeId) : undefined
  const loungeProfiles: Record<string, LoungeProfile | null> = Object.fromEntries((activeLounge?.members ?? []).map((member) => [member.id, { handle: member.handle, nickname: member.nickname, avatar_url: member.avatar_url }]))
  const windowContent = activeRoom ? (
    <ChatWindow
      key={activeRoom.id}
      room={activeRoom}
      viewerId={viewerId}
      messages={messagesByRoom[activeRoom.id] || []}
      status={messagesByRoom[activeRoom.id] ? "ready" : messageLoadFailed[activeRoom.id] ? "failed" : "loading"}
      onRetry={() => loadRoomMessages(activeRoom.id)}
      hasOlder={hasOlderByRoom[activeRoom.id] ?? false}
      visible={windowShown && panelOpen && pageVisible}
      onClose={closeWindow}
      onLoadOlder={() => fetchMessages(activeRoom.id, messagesByRoom[activeRoom.id]?.[0]?.created_at)}
      onSent={recordSentMessage}
      onLeft={() => removeRoom(activeRoom.id)}
    />
  ) : activeLounge ? (
    <section aria-label={`${activeLounge.name} 스터디 라운지`} className="flex h-full w-full flex-col bg-card">
      <header className="flex items-center gap-1 border-b px-3 py-2">
        <span className="mr-1 text-base" aria-hidden="true">{activeLounge.emoji}</span>
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{activeLounge.name}</h2>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="스터디룸으로 이동"
          render={<Link href={`/study/${activeLounge.id}`} onClick={closeForNavigation} />}
          nativeButton={false}
        >
          <ExternalLink />
        </Button>
        <Button type="button" variant="ghost" size="icon-xs" onClick={closeWindow} aria-label="대화창 닫기"><X /></Button>
      </header>
      <div className="min-h-0 flex-1">
        <StudyLounge
          key={activeLounge.id}
          studyId={activeLounge.id}
          currentUserId={viewerId}
          memberProfiles={loungeProfiles}
          compact
          active={windowShown && panelOpen}
        />
      </div>
    </section>
  ) : null

  const chatWindow = windowContent && (
    <div
      ref={windowRef}
      tabIndex={-1}
      inert={!windowShown}
      className={cn(
        "bg-card outline-none motion-reduce:transition-none",
        desktop
          // 목록 카드와 폭이 같아야 뒤로 들어갔을 때 삐져나오지 않는다.
          ? "relative z-0 h-[28rem] w-80 overflow-hidden rounded-2xl border shadow-overlay"
          : "fixed inset-0 z-50",
        windowShown
          ? "pointer-events-auto translate-x-0 opacity-100 [transition:translate_var(--dur-move)_var(--ease-app)]"
          // 닫힐 때는 불투명한 채로 목록 뒤로 빨려 들어간 다음에 사라진다.
          : cn(
            "pointer-events-none opacity-0 [transition:translate_var(--dur-move)_var(--ease-app),opacity_0s_linear_var(--dur-move)]",
            desktop ? "translate-x-[calc(100%+0.75rem)]" : "translate-x-full",
          ),
      )}
    >
      {windowContent}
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
      onNavigate={closeForNavigation}
    />
  )

  // 최소화는 목록과 대화창을 한 덩어리로 접는다. 다시 열면 보던 대화창이 그대로 돌아온다.
  function togglePanel() {
    if (!panelOpen && activeRef.current.id && activeRef.current.shown) {
      const targetId = activeRef.current.id
      if (activeRef.current.kind === "chat") patchRoom(targetId, (room) => ({ ...room, unread_count: 0 }))
      else setLounges((current) => current?.map((lounge) => lounge.id === targetId ? { ...lounge, unread_count: 0 } : lounge) ?? current)
    }
    setPanelOpen(!panelOpen)
  }

  const collapseMotion = panelOpen
    ? "translate-y-0 scale-100 opacity-100"
    : "pointer-events-none translate-y-3 scale-95 opacity-0"

  const panel = (
    <section
      ref={panelRef}
      aria-label="채팅 목록"
      inert={!desktop && !panelOpen}
      className={cn(
        "pointer-events-auto flex flex-col overflow-hidden rounded-2xl border bg-card shadow-overlay",
        desktop
          ? "relative z-10 h-[28rem] w-80"
          : cn("fixed inset-x-4 bottom-20 z-40 h-[70dvh] origin-bottom-right transition duration-200 ease-app motion-reduce:transition-none", collapseMotion),
      )}
    >
      <div role="group" aria-label="채팅 종류" className="flex border-b px-2 pt-2">
        {([["chat", "채팅", chatUnread], ["lounge", "스터디 라운지", loungeUnread]] as const).map(([value, label, unread]) => (
          <button
            key={value}
            type="button"
            aria-pressed={tab === value}
            onClick={() => setTab(value)}
            className={cn(
              "relative flex flex-1 items-center justify-center gap-1.5 pb-2.5 pt-1 text-sm outline-none transition-colors focus-visible:text-foreground",
              tab === value ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {/* 배지는 글자 오른쪽에 띄워, 생기고 사라질 때 가운데 놓인 탭 이름이 옆으로 밀리지 않게 한다. */}
            <span className="relative">
              {label}
              {unread > 0 && (
                <CountBadge count={unread} className="absolute left-full top-1/2 ml-1.5 -translate-y-1/2" />
              )}
            </span>
            <span className={cn("absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-foreground transition-opacity", tab === value ? "opacity-100" : "opacity-0")} />
          </button>
        ))}
      </div>
      {tab === "chat" ? roomList : loungeList}
    </section>
  )

  return (
    <>
      {/* 여는 버튼을 목록보다 앞에 둔다. 화면 위치는 fixed라 그대로이고, 버튼에서 Tab을 누르면 바로 목록으로 들어간다. */}
      <Button
        type="button"
        size="icon-lg"
        className="fixed bottom-4 right-4 z-40 rounded-full shadow-overlay"
        ref={toggleRef}
        onClick={togglePanel}
        aria-expanded={panelOpen}
        aria-label={panelOpen ? "채팅 닫기" : totalUnread > 0 ? `채팅 열기, 안 읽은 메시지 ${totalUnread}개` : "채팅 열기"}
      >
        {panelOpen ? <X className="size-5" /> : <MessageCircle className="size-5" />}
        {!panelOpen && totalUnread > 0 && (
          <CountBadge
            key={totalUnread}
            count={totalUnread}
            className="absolute -right-0.5 -top-0.5 animate-in zoom-in-50 ring-2 ring-background duration-200 ease-app motion-reduce:animate-none"
          />
        )}
      </Button>
      {desktop ? (
        <div
          inert={!panelOpen}
          className={cn(
            "pointer-events-none fixed bottom-20 right-4 z-40 flex origin-bottom-right items-end gap-3 transition duration-200 ease-app motion-reduce:transition-none",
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
      {dialog}
    </>
  )
}
