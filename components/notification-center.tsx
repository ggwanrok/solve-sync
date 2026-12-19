"use client"

import { Bell, BellRing, Check, CircleAlert, Crown, Hand, MessageCircle } from "lucide-react"
import { useRouter } from "next/navigation"
import { useOptimistic, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useActionTransition } from "@/lib/use-pending-action"
import { authenticatedFetch } from "@/lib/authenticated-fetch"
import { confirmLeave } from "@/lib/leave-guard"
import type { StudyNotification, StudyNotificationInbox, StudyNotificationType } from "@/lib/study-notification"
import { cn } from "@/lib/utils"
import { formatMonthDay } from "@/lib/date-format"
import { CountBadge } from "@/components/count-badge"

const notificationIcon: Record<StudyNotificationType, typeof Bell> = {
  goal_reminder: BellRing,
  goal_missed: CircleAlert,
  weekly_summary: Crown,
  period_summary: Crown,
  poke: Hand,
  mention: MessageCircle,
}

function relativeDate(value: string) {
  const elapsed = Date.now() - new Date(value).getTime()
  const minutes = Math.max(0, Math.floor(elapsed / 60_000))
  if (minutes < 1) return "방금"
  if (minutes < 60) return `${minutes}분 전`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}시간 전`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}일 전`
  return formatMonthDay(value)
}

async function markRead(id?: string) {
  const response = await authenticatedFetch("/api/notifications", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(id ? { id } : {}),
  })
  if (!response.ok) {
    const result = await response.json().catch(() => null) as { error?: string } | null
    throw new Error(result?.error || "알림을 읽음 처리하지 못했어요.")
  }
}

// onRefresh: 알림함과 받은 친구 요청 수만 새로 받는다(app-shell). 벨을 열 때와 읽음 처리한 뒤에 부른다.
export function NotificationCenter({ inbox, onRefresh }: { inbox: StudyNotificationInbox; onRefresh: () => void }) {
  const router = useRouter()
  const [pending, run] = useActionTransition()
  const [open, setOpen] = useState(false)
  const [{ items, unreadCount }, markOptimistically] = useOptimistic(
    inbox,
    (current: StudyNotificationInbox, id: string | null): StudyNotificationInbox => {
      const readAt = new Date().toISOString()
      const wasUnread = id !== null && current.items.some((item) => item.id === id && !item.readAt)
      return {
        ...current,
        items: current.items.map((item) => !item.readAt && (id === null || item.id === id) ? { ...item, readAt } : item),
        unreadCount: id === null ? 0 : Math.max(0, current.unreadCount - (wasUnread ? 1 : 0)),
      }
    },
  )

  function openNotification(item: StudyNotification) {
    if (!confirmLeave()) return
    // 원래 하려던 이동을 먼저 하고, 읽음 처리는 뒤에서 한다. 읽음 처리가 실패해도 이동은 막지 않는다.
    setOpen(false)
    router.push(item.url)
    if (item.readAt) return
    run(async () => {
      try {
        markOptimistically(item.id)
        await markRead(item.id)
        onRefresh()
      } catch {
        // 다음에 알림함을 열 때 다시 안 읽음으로 보인다. 이동은 이미 했으므로 따로 알리지 않는다.
      }
    })
  }

  function markAllRead() {
    if (!unreadCount) return
    run(async () => {
      markOptimistically(null)
      try {
        await markRead()
        onRefresh()
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "알림을 읽음 처리하지 못했어요.")
      }
    })
  }

  return (
    <DropdownMenu open={open} onOpenChange={(nextOpen) => {
      setOpen(nextOpen)
      if (nextOpen) onRefresh()
    }}>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="relative"
            aria-label={unreadCount > 0 ? `알림 ${unreadCount}개, 알림함 열기` : "알림함 열기"}
          />
        }
      >
        <Bell className="size-5" />
        {unreadCount > 0 && (
          <CountBadge count={unreadCount} className="absolute right-0.5 top-0.5 -translate-y-1/4 translate-x-1/4 ring-2 ring-background" />
        )}
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" sideOffset={10} className="w-[min(calc(100vw-2rem),25rem)] overflow-hidden p-0">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <div>
            <p className="text-sm font-semibold">알림</p>
            {/* 비었을 때는 아래 본문이 이미 말하므로 머리에서는 말하지 않는다 */}
            {items.length > 0 && (
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {unreadCount > 0 ? `읽지 않은 알림 ${unreadCount}개` : "모두 읽었어요"}
              </p>
            )}
          </div>
          {unreadCount > 0 && (
            <Button type="button" variant="ghost" size="xs" onClick={markAllRead} disabled={pending} aria-busy={pending} className="gap-1 text-muted-foreground">
              <Check />
              모두 읽음
            </Button>
          )}
        </div>

        {inbox.failed && items.length === 0 ? (
          <div role="alert" className="flex flex-col items-center gap-3 px-6 py-10 text-center text-sm text-muted-foreground">
            알림을 불러오지 못했어요.
            <Button type="button" variant="outline" size="sm" onClick={onRefresh}>다시 시도</Button>
          </div>
        ) : items.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-medium">아직 쌓인 알림이 없어요</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">스터디 목표와 멤버 소식을 여기에 모아 드릴게요.</p>
          </div>
        ) : (
          <div className="max-h-[min(32rem,calc(100vh-8rem))] space-y-1 overflow-y-auto p-2">
            {items.map((item) => {
              const Icon = notificationIcon[item.type] || Bell
              return (
                <DropdownMenuItem
                  key={item.id}
                  disabled={pending}
                  closeOnClick={false}
                  onClick={() => openNotification(item)}
                  className={cn(
                    "items-start gap-3 rounded-xl px-3.5 py-3.5",
                    !item.readAt && "bg-muted/70 focus:bg-muted",
                  )}
                >
                  <span className={cn(
                    "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full",
                    item.type === "goal_missed" ? "bg-warning/15 text-foreground" : "bg-muted text-muted-foreground",
                  )}>
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-xs font-semibold">{item.title}</span>
                      {!item.readAt && <><span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-primary" /><span className="sr-only">읽지 않음</span></>}
                      <time dateTime={item.createdAt} suppressHydrationWarning className="ml-auto shrink-0 text-[11px] font-normal text-muted-foreground">{relativeDate(item.createdAt)}</time>
                    </span>
                    <span className="mt-1 block text-xs font-normal leading-relaxed text-muted-foreground">{item.body}</span>
                  </span>
                </DropdownMenuItem>
              )
            })}
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
