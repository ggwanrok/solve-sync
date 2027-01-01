"use client"

import { useActionTransition, usePendingAction } from "@/lib/use-pending-action"
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react"
import type { RealtimeChannel } from "@supabase/supabase-js"
import { LoaderCircle, MessageSquare, RefreshCw, Send, WifiOff } from "lucide-react"
import { useSearchParams } from "next/navigation"
import { toast } from "sonner"
import { addStudyComment } from "@/app/actions"
import { UserAvatar } from "@/components/user-avatar"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { splitStudyMentionText, studyMentionQuery, type StudyMentionCandidate } from "@/lib/study-mentions"
import { formatMonthDayTime } from "@/lib/date-format"
import { cn } from "@/lib/utils"
import { createClient } from "@/utils/supabase/client"
import { koreanMessage } from "@/lib/korean-message"

export type LoungeComment = {
  id: string
  study_id: string
  author_id: string
  message: string
  created_at: string
  profile: LoungeProfile | null
}

export type LoungeProfile = {
  handle: string
  nickname: string
  avatar_url: string | null
}

type InsertedComment = Omit<LoungeComment, "profile">

function appendComment(comments: LoungeComment[], comment: LoungeComment) {
  if (comments.some((item) => item.id === comment.id)) return comments

  const optimisticIndex = comments.findIndex(
    (item) => item.id.startsWith("optimistic-") && item.author_id === comment.author_id && item.message === comment.message,
  )
  if (optimisticIndex === -1) return [...comments, comment]

  const next = [...comments]
  next[optimisticIndex] = comment
  return next
}

const COMMENTS_PAGE_SIZE = 50
const DEGRADED_SYNC_INTERVAL_MS = 5_000
const COMMENT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

type RealtimeStatus = "connecting" | "connected" | "degraded"
type RecentSyncTrigger = "polling" | "realtime-subscribed" | "visibility" | "manual"

function describeSyncError(error: unknown) {
  if (!error || typeof error !== "object") return { message: String(error) }

  const value = error as Record<string, unknown>
  return {
    name: value.name,
    code: value.code,
    message: value.message,
    details: value.details,
    hint: value.hint,
    cause: value.cause,
  }
}

function mergeComments(current: LoungeComment[], incoming: LoungeComment[]) {
  const comments = new Map(current.map((comment) => [comment.id, comment]))
  incoming.forEach((comment) => comments.set(comment.id, comment))
  return Array.from(comments.values()).sort((first, second) => {
    const timeDifference = Date.parse(first.created_at) - Date.parse(second.created_at)
    return timeDifference || first.id.localeCompare(second.id)
  })
}

export function StudyLounge({
  studyId,
  currentUserId,
  memberProfiles,
  compact = false,
  active = true,
}: {
  studyId: string
  currentUserId: string
  memberProfiles: Record<string, LoungeProfile | null>
  /** 채팅 대화창 안에 넣을 때: 카드·헤더 없이 부모 높이를 채운다. */
  compact?: boolean
  /** 화면에 보이는 동안만 읽음 처리한다(채팅창이 최소화되면 false). */
  active?: boolean
}) {
  const [comments, setComments] = useState<LoungeComment[]>([])
  const [message, setMessage] = useState("")
  const [selectedMentionIds, setSelectedMentionIds] = useState<string[]>([])
  const [activeMentionIndex, setActiveMentionIndex] = useState(0)
  const { pending, start: startPending, finish: finishPending } = usePendingAction()
  const [loadingInitial, setLoadingInitial] = useState(true)
  // 처음 불러오기에 실패하면 "첫 메시지를 남겨 보세요" 대신 실패와 다시 시도를 보여 준다. 이후 동기화가 성공하면 풀린다.
  const [loadFailed, setLoadFailed] = useState(false)
  const [retrying, runRetry] = useActionTransition()
  const loadingOlderRef = useRef(false)
  const reconnectPendingRef = useRef(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [hasOlder, setHasOlder] = useState(false)
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>("connecting")
  const [manualReconnectPending, setManualReconnectPending] = useState(false)
  const [channelGeneration, setChannelGeneration] = useState(0)
  const [highlightedCommentId, setHighlightedCommentId] = useState<string | null>(null)
  const messageInputRef = useRef<HTMLInputElement>(null)
  const scrollAreaRef = useRef<HTMLDivElement>(null)
  const preserveScrollHeightRef = useRef<number | null>(null)
  // 위로 올려 지난 메시지를 읽는 중이면 새로 받아도 맨 아래로 끌어내리지 않는다(chat-window.tsx와 같다).
  const nearBottomRef = useRef(true)
  const lastCommentIdRef = useRef<string | null>(null)
  const initialLoadStartedRef = useRef(false)
  const realtimeHealthyRef = useRef(false)
  const recentSyncInFlightRef = useRef(false)
  const realtimeChannelRef = useRef<RealtimeChannel | null>(null)
  const focusedCommentRef = useRef<string | null>(null)
  const targetFetchAttemptedRef = useRef<string | null>(null)
  const supabaseRef = useRef(createClient())
  const searchParams = useSearchParams()
  const targetCommentId = compact ? null : searchParams.get("comment")
  const mentionCandidates = useMemo<StudyMentionCandidate[]>(() => (
    Object.entries(memberProfiles)
      .flatMap(([id, profile]) => profile?.nickname?.trim() ? [{ id, nickname: profile.nickname.trim() }] : [])
  ), [memberProfiles])
  const mentionSuggestions = useMemo(() => {
    const query = studyMentionQuery(message)
    if (query == null) return []
    return Object.entries(memberProfiles)
      .filter(([userId, profile]) => userId !== currentUserId && profile?.nickname?.trim().toLocaleLowerCase().startsWith(query))
      .sort((first, second) => (first[1]?.nickname || "").localeCompare(second[1]?.nickname || ""))
      .slice(0, 5)
  }, [currentUserId, memberProfiles, message])

  const fetchCommentPage = useCallback(async (before?: string) => {
    let query = supabaseRef.current
      .from("study_comments")
      .select("id,study_id,author_id,message,created_at,profile:profiles!study_comments_author_id_fkey(handle,nickname,avatar_url)")
      .eq("study_id", studyId)
      .order("created_at", { ascending: false })
      .limit(COMMENTS_PAGE_SIZE + 1)

    if (before) query = query.lt("created_at", before)
    const { data, error } = await query
    if (error) throw error

    const rows = (data || []) as unknown as LoungeComment[]
    return {
      comments: rows.slice(0, COMMENTS_PAGE_SIZE).reverse(),
      hasMore: rows.length > COMMENTS_PAGE_SIZE,
    }
  }, [studyId])

  const fetchCommentById = useCallback(async (commentId: string) => {
    const { data, error } = await supabaseRef.current
      .from("study_comments")
      .select("id,study_id,author_id,message,created_at,profile:profiles!study_comments_author_id_fkey(handle,nickname,avatar_url)")
      .eq("id", commentId)
      .eq("study_id", studyId)
      .maybeSingle()
    if (error) throw error
    return data as unknown as LoungeComment | null
  }, [studyId])

  const loadRecentComments = useCallback(async (trigger: RecentSyncTrigger) => {
    if (recentSyncInFlightRef.current) {
      console.debug("study lounge recent sync skipped", { studyId, trigger, reason: "request-in-flight" })
      return
    }

    recentSyncInFlightRef.current = true
    const startedAt = performance.now()
    console.info("study lounge recent sync started", {
      studyId,
      trigger,
      visibilityState: document.visibilityState,
      realtimeHealthy: realtimeHealthyRef.current,
    })

    try {
      const page = await fetchCommentPage()
      setComments((current) => mergeComments(current, page.comments))
      setLoadFailed(false)
      console.info("study lounge recent sync completed", {
        studyId,
        trigger,
        fetchedCount: page.comments.length,
        durationMs: Math.round(performance.now() - startedAt),
      })
    } catch (error) {
      console.error("study lounge recent sync failed", {
        studyId,
        trigger,
        visibilityState: document.visibilityState,
        realtimeHealthy: realtimeHealthyRef.current,
        durationMs: Math.round(performance.now() - startedAt),
        error: describeSyncError(error),
      })
    } finally {
      recentSyncInFlightRef.current = false
    }
  }, [fetchCommentPage, studyId])

  // 서버가 화면을 새로 그리면 memberProfiles는 내용이 같아도 새 객체다. 채널이 그때마다 끊겼다 다시 이어지지 않게 effect 밖에서 읽는다.
  const receiveComment = useEffectEvent((inserted: InsertedComment) => {
    setComments((current) => appendComment(current, { ...inserted, profile: memberProfiles[inserted.author_id] ?? null }))
  })

  useEffect(() => {
    const supabase = supabaseRef.current
    let active = true
    const channel = supabase
      // 같은 라운지를 페이지와 채팅창에서 동시에 열 수 있으므로 채널 이름을 나눈다.
      .channel(`study-lounge-${studyId}${compact ? "-dock" : ""}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "study_comments", filter: `study_id=eq.${studyId}` },
        (payload) => {
          const inserted = payload.new as InsertedComment
          if (inserted.id && inserted.study_id === studyId) receiveComment(inserted)
        },
      )
      .subscribe((status, error) => {
        if (!active) return

        console.info("study lounge realtime status changed", {
          studyId,
          status,
          visibilityState: document.visibilityState,
          error: error ? describeSyncError(error) : undefined,
        })

        if (status === "SUBSCRIBED") {
          realtimeHealthyRef.current = true
          setRealtimeStatus("connected")
          reconnectPendingRef.current = false
          setManualReconnectPending(false)
          // Postgres Changes does not replay events missed while reconnecting.
          void loadRecentComments("realtime-subscribed")
          return
        }

        realtimeHealthyRef.current = false
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setRealtimeStatus("degraded")
          reconnectPendingRef.current = false
          setManualReconnectPending(false)
          console.error("study lounge realtime subscription failed", {
            studyId,
            status,
            error: error ? describeSyncError(error) : undefined,
          })
        } else if (status === "CLOSED") {
          reconnectPendingRef.current = false
          setManualReconnectPending(false)
          setRealtimeStatus("degraded")
        }
      })
    realtimeChannelRef.current = channel

    if (!initialLoadStartedRef.current) {
      initialLoadStartedRef.current = true
      void fetchCommentPage()
        .then((page) => {
          setComments((current) => mergeComments(current, page.comments))
          setHasOlder(page.hasMore)
        })
        .catch((error) => {
          console.error("study lounge initial sync failed", { studyId, error: describeSyncError(error) })
          setLoadFailed(true)
        })
        .finally(() => setLoadingInitial(false))
    }

    const handleVisibility = () => {
      console.info("study lounge visibility changed", {
        studyId,
        visibilityState: document.visibilityState,
        realtimeHealthy: realtimeHealthyRef.current,
      })
      if (document.visibilityState === "visible") void loadRecentComments("visibility")
    }
    const fallbackSync = window.setInterval(() => {
      if (!realtimeHealthyRef.current && document.visibilityState === "visible") {
        void loadRecentComments("polling")
      }
    }, DEGRADED_SYNC_INTERVAL_MS)

    document.addEventListener("visibilitychange", handleVisibility)
    return () => {
      active = false
      realtimeHealthyRef.current = false
      window.clearInterval(fallbackSync)
      if (realtimeChannelRef.current === channel) {
        realtimeChannelRef.current = null
        void supabase.removeChannel(channel)
      }
      document.removeEventListener("visibilitychange", handleVisibility)
    }
  }, [channelGeneration, compact, fetchCommentPage, loadRecentComments, studyId])

  const latestCommentId = comments.at(-1)?.id ?? null
  useEffect(() => {
    if (!active || !latestCommentId || document.visibilityState !== "visible") return
    void supabaseRef.current.rpc("mark_study_lounge_read", { target_study: studyId }).then(({ error }) => {
      if (error) console.error("study lounge mark read failed", { studyId, message: error.message })
    })
  }, [active, latestCommentId, studyId])

  useEffect(() => {
    const element = scrollAreaRef.current
    if (!element) return
    if (preserveScrollHeightRef.current != null) {
      element.scrollTop += element.scrollHeight - preserveScrollHeightRef.current
      preserveScrollHeightRef.current = null
    } else {
      const last = comments.at(-1)
      const sentByMe = last?.author_id === currentUserId && last.id !== lastCommentIdRef.current
      if (nearBottomRef.current || sentByMe) element.scrollTop = element.scrollHeight
    }
    lastCommentIdRef.current = comments.at(-1)?.id ?? null
  }, [comments, currentUserId])

  useEffect(() => {
    if (!targetCommentId || !COMMENT_ID_PATTERN.test(targetCommentId) || focusedCommentRef.current === targetCommentId) return

    const target = comments.find((comment) => comment.id === targetCommentId)
    if (!target) {
      if (targetFetchAttemptedRef.current === targetCommentId) return
      targetFetchAttemptedRef.current = targetCommentId
      void fetchCommentById(targetCommentId)
        .then((comment) => {
          if (comment) setComments((current) => appendComment(current, comment))
        })
        .catch((error) => console.error("study lounge target comment lookup failed", { studyId, targetCommentId, error: describeSyncError(error) }))
      return
    }

    focusedCommentRef.current = targetCommentId
    const frame = window.requestAnimationFrame(() => {
      setHighlightedCommentId(targetCommentId)
      document.getElementById(`study-comment-${targetCommentId}`)?.scrollIntoView({ behavior: "smooth", block: "center" })
    })
    const timeout = window.setTimeout(() => setHighlightedCommentId(null), 4_500)
    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(timeout)
    }
  }, [comments, fetchCommentById, studyId, targetCommentId])

  async function loadOlderComments() {
    const oldest = comments[0]
    if (!oldest || loadingOlderRef.current) return
    loadingOlderRef.current = true
    setLoadingOlder(true)
    preserveScrollHeightRef.current = scrollAreaRef.current?.scrollHeight ?? null
    try {
      const page = await fetchCommentPage(oldest.created_at)
      setComments((current) => mergeComments(current, page.comments))
      setHasOlder(page.hasMore)
    } catch (error) {
      preserveScrollHeightRef.current = null
      toast.error(koreanMessage(error, "이전 메시지를 불러오지 못했어요."))
    } finally {
      loadingOlderRef.current = false
      setLoadingOlder(false)
    }
  }

  async function handleRealtimeReconnect() {
    if (reconnectPendingRef.current) return
    reconnectPendingRef.current = true

    const supabase = supabaseRef.current
    const currentChannel = realtimeChannelRef.current
    realtimeHealthyRef.current = false
    setRealtimeStatus("connecting")
    setManualReconnectPending(true)
    console.info("study lounge manual reconnect started", { studyId })

    try {
      if (currentChannel) {
        const result = await supabase.removeChannel(currentChannel)
        if (realtimeChannelRef.current === currentChannel) realtimeChannelRef.current = null
        console.info("study lounge previous realtime channel removed", { studyId, result })
      }
    } catch (error) {
      console.error("study lounge previous realtime channel removal failed", {
        studyId,
        error: describeSyncError(error),
      })
    } finally {
      setRealtimeStatus("connecting")
      setChannelGeneration((current) => current + 1)
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextMessage = message.trim()
    if (!nextMessage || !startPending()) return

    const optimisticId = `optimistic-${crypto.randomUUID()}`
    const nextMentionIds = selectedMentionIds
    const optimisticComment: LoungeComment = {
      id: optimisticId,
      study_id: studyId,
      author_id: currentUserId,
      message: nextMessage,
      created_at: new Date().toISOString(),
      profile: memberProfiles[currentUserId] ?? null,
    }

    setComments((current) => [...current, optimisticComment])
    setMessage("")
    setSelectedMentionIds([])
    messageInputRef.current?.focus()
    try {
      const result = await addStudyComment(studyId, nextMessage, nextMentionIds)
      if (!result.ok) throw new Error(result.message)
      const inserted = result.comment
      setComments((current) => {
        const withoutOptimistic = current.filter((comment) => comment.id !== optimisticId)
        return appendComment(withoutOptimistic, {
          ...inserted,
          profile: memberProfiles[inserted.author_id] ?? null,
        })
      })
    } catch (error) {
      setComments((current) => current.filter((comment) => comment.id !== optimisticId))
      setMessage((current) => current || nextMessage)
      setSelectedMentionIds((current) => current.length > 0 ? current : nextMentionIds)
      toast.error(koreanMessage(error, "메시지를 보내지 못했어요."))
    } finally {
      finishPending()
    }
  }

  function selectMention(userId: string, nickname: string) {
    setMessage((current) => current.replace(/(^|\s)@[^\n]{0,20}$/u, (_, prefix: string) => `${prefix}@${nickname} `))
    setSelectedMentionIds((current) => current.includes(userId) ? current : [...current, userId])
    setActiveMentionIndex(0)
    messageInputRef.current?.focus()
  }

  function handleMessageChange(event: React.ChangeEvent<HTMLInputElement>) {
    setMessage(event.target.value)
    setActiveMentionIndex(0)
  }

  function handleMessageKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (mentionSuggestions.length === 0) return
    if (event.key === "ArrowDown") {
      event.preventDefault()
      setActiveMentionIndex((current) => (current + 1) % mentionSuggestions.length)
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      setActiveMentionIndex((current) => (current - 1 + mentionSuggestions.length) % mentionSuggestions.length)
    } else if (event.key === "Enter") {
      const [userId, profile] = mentionSuggestions[activeMentionIndex] || []
      if (!userId || !profile?.nickname) return
      event.preventDefault()
      selectMention(userId, profile.nickname)
    } else if (event.key === "Escape") {
      event.preventDefault()
      setMessage((current) => current.replace(/(^|\s)@[^\n]{0,20}$/u, "$1"))
      setActiveMentionIndex(0)
    }
  }

  function renderMessageText(value: string) {
    return splitStudyMentionText(value, mentionCandidates).map((part, index) => (
      <span key={`${part.text}-${index}`} className={part.mentionUserId ? "font-semibold text-primary" : undefined}>{part.text}</span>
    ))
  }

  const body = (
    <>
      {/* 연결 끊김 배너는 메시지 영역 높이 안에서 자리를 나눠 써서, 끼어들 때 카드가 커지지 않게 한다. */}
      <div className={cn("flex flex-col", compact ? "min-h-0 flex-1" : "h-72 sm:h-80")}>
        {(realtimeStatus === "degraded" || manualReconnectPending) && (
          <div className="mb-4 flex shrink-0 items-center gap-3 rounded-xl bg-destructive/5 p-3 ring-1 ring-destructive/15" role="status">
            {manualReconnectPending
              ? <LoaderCircle className="size-4 shrink-0 animate-spin text-muted-foreground" />
              : <WifiOff className="size-4 shrink-0 text-destructive-strong" />}
            <div className="min-w-0 flex-1">
              <p className={manualReconnectPending ? "text-xs font-medium" : "text-xs font-medium text-destructive-strong"}>
                {manualReconnectPending ? "실시간 채팅을 재연결하는 중이에요." : "실시간 연결이 끊어졌어요."}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {manualReconnectPending ? "기존 채팅 목록과 입력은 계속 사용할 수 있어요." : "5초마다 새 메시지를 동기화하고 있어요."}
              </p>
            </div>
            <Button type="button" variant="outline" size="xs" onClick={handleRealtimeReconnect} disabled={manualReconnectPending} aria-busy={manualReconnectPending}>
              <RefreshCw />
              재연결
            </Button>
          </div>
        )}
        <div ref={scrollAreaRef} onScroll={(event) => {
          const element = event.currentTarget
          nearBottomRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80
        }} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain pr-2">
          {loadingInitial ? (
            <div className="flex h-full shrink-0 items-center justify-center gap-2 text-xs text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />메시지를 불러오는 중</div>
          ) : loadFailed && comments.length === 0 ? (
            <div role="alert" className="flex h-full shrink-0 flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
              메시지를 불러오지 못했어요
              <Button type="button" variant="outline" size="sm" disabled={retrying} aria-busy={retrying} onClick={() => runRetry(() => loadRecentComments("manual"))}>다시 시도</Button>
            </div>
          ) : comments.length === 0 ? (
            <div className="flex h-full shrink-0 flex-col items-center justify-center text-center">
              <p className="text-sm font-medium">첫 메시지를 남겨 보세요</p>
              <p className="mt-1 text-xs text-muted-foreground">멤버들과 목표와 진행 상황을 나눌 수 있어요.</p>
            </div>
          ) : <>
            {hasOlder && <Button type="button" variant="ghost" size="sm" className="mx-auto shrink-0" onClick={loadOlderComments} disabled={loadingOlder} aria-busy={loadingOlder}>이전 메시지 불러오기</Button>}
            {comments.map((comment) => {
              const isCurrentUser = comment.author_id === currentUserId
              const name = comment.profile?.nickname || comment.profile?.handle || "멤버"
              return (
                <div key={comment.id} className={cn("flex gap-2", isCurrentUser && "flex-row-reverse")}>
                  <UserAvatar name={name} imageUrl={comment.profile?.avatar_url} className="size-8" />
                  <div className={cn("min-w-0 max-w-[calc(100%-2.5rem)]", isCurrentUser && "text-right")}>
                    <div className={cn("flex items-baseline gap-2", isCurrentUser && "flex-row-reverse")}>
                      <p className="truncate text-xs font-medium">{isCurrentUser ? "나" : name}</p>
                      <time className="shrink-0 text-[11px] text-muted-foreground" dateTime={comment.created_at}>{formatMonthDayTime(comment.created_at)}</time>
                    </div>
                    <p
                      id={`study-comment-${comment.id}`}
                      className={cn(
                        "mt-1 w-fit max-w-full whitespace-pre-wrap break-words rounded-2xl bg-muted px-3 py-2 text-left text-sm transition-shadow duration-400 ease-app",
                        isCurrentUser ? "ml-auto rounded-tr-sm bg-secondary text-secondary-foreground" : "rounded-tl-sm",
                        highlightedCommentId === comment.id && "bg-primary/10 ring-2 ring-primary/70",
                      )}
                      aria-current={highlightedCommentId === comment.id ? "true" : undefined}
                    >{renderMessageText(comment.message)}</p>
                  </div>
                </div>
              )
            })}
          </>}
        </div>
      </div>
        <form className={cn("flex gap-2", compact ? "mt-3" : "mt-4")} onSubmit={handleSubmit}>
          <div className="relative min-w-0 flex-1">
            {mentionSuggestions.length > 0 && (
              <div className="absolute bottom-full left-0 right-0 z-10 mb-2 overflow-hidden rounded-xl border bg-popover p-1 shadow-overlay" role="listbox" aria-label="멘션할 멤버">
                {mentionSuggestions.map(([userId, profile], index) => (
                  <button
                    key={userId}
                    type="button"
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs hover:bg-muted",
                      index === activeMentionIndex && "bg-muted",
                    )}
                    role="option"
                    aria-selected={index === activeMentionIndex}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActiveMentionIndex(index)}
                    onClick={() => profile?.nickname && selectMention(userId, profile.nickname)}
                  >
                    <span className="font-semibold">@{profile?.nickname}</span>
                    <span className="truncate text-muted-foreground">@{profile?.handle}</span>
                  </button>
                ))}
              </div>
            )}
            <Input ref={messageInputRef} value={message} onChange={handleMessageChange} onKeyDown={handleMessageKeyDown} placeholder="멤버들에게 메시지 보내기" aria-label="라운지 메시지" maxLength={500} />
          </div>
          <Button type="submit" size="icon" disabled={pending || !message.trim()} aria-busy={pending} aria-label="메시지 전송"><Send className="size-4" /></Button>
        </form>
    </>
  )

  if (compact) return <div className="flex h-full min-h-0 flex-col p-3">{body}</div>

  return (
    <Card className="h-fit lg:sticky lg:top-20">
      <CardHeader className="flex flex-row items-center gap-2">
        <MessageSquare className="size-4 text-muted-foreground" />
        <CardTitle className="text-base">스터디 라운지</CardTitle>
        <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground" aria-live="polite">
          {realtimeStatus === "connecting" && <LoaderCircle className="size-3 animate-spin" />}
          {realtimeStatus === "connected" ? "실시간 연결됨" : realtimeStatus === "degraded" ? "연결 끊김" : manualReconnectPending ? "재연결 중" : "연결 중"}
        </span>
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  )
}
