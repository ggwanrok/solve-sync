"use client"

import { Popover } from "@base-ui/react/popover"
import { RefreshCw, UserRound } from "lucide-react"
import { MotionConfig } from "motion/react"
import Link, { useLinkStatus } from "next/link"
import { usePathname } from "next/navigation"
import { Suspense, useCallback, useState } from "react"
import { Logo } from "@/components/logo"
import { ContributionGraph, type ContributionDay } from "@/components/contribution-graph"
import { ThemeToggle } from "@/components/theme-toggle"
import { AccountDialog, type AccountUser } from "@/components/account-dialog"
import { ChatDock } from "@/components/chat-dock"
import { ExtensionConnectionMenu, ExtensionConnectionProvider } from "@/components/extension-browser-connection"
import { NotificationCenter } from "@/components/notification-center"
import { UserAvatar } from "@/components/user-avatar"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { StudyNotificationInbox } from "@/lib/study-notification"
import { CountBadge } from "@/components/count-badge"
import { allowLeave, confirmLeave } from "@/lib/leave-guard"
import { authenticatedFetch } from "@/lib/authenticated-fetch"

export type ShellUser = AccountUser & { pendingFriendRequestCount: number }

const nav = [
  { href: "/", label: "대시보드" },
  { href: "/friends", label: "친구" },
  { href: "/study", label: "스터디룸" },
  { href: "/notes", label: "문제" },
]

// 이동 중인 링크는 글자만 흐리게 해서, 옆에 스피너를 끼워 메뉴가 밀리지 않게 한다.
function NavLabel({ active, children }: { active: boolean; children: React.ReactNode }) {
  const { pending } = useLinkStatus()
  return <span aria-busy={pending} className={cn("transition-opacity", pending && "opacity-50", active && "underline decoration-primary decoration-2 underline-offset-[7px]")}>{children}</span>
}

function NavLinks({ pendingFriendRequestCount }: { pendingFriendRequestCount: number }) {
  const pathname = usePathname()
  return (
    <nav aria-label="주 메뉴" className="flex h-12 items-stretch justify-between gap-0.5 whitespace-nowrap lg:h-full lg:justify-start lg:gap-1">
      {nav.map((item) => {
        const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            prefetch
            // 칸이 머리 줄 높이만큼 길어서 바탕을 칠하면 큰 판이 뜬다. 커서를 올리면 글자색만 바꾼다.
            className={cn(
              "flex h-full items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-semibold transition-colors sm:px-3",
              active
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <NavLabel active={active}>{item.label}</NavLabel>
            {item.href === "/friends" && pendingFriendRequestCount > 0 && (
              <CountBadge count={pendingFriendRequestCount} aria-label={`받은 친구 요청 ${pendingFriendRequestCount}건`} />
            )}
          </Link>
        )
      })}
    </nav>
  )
}

function ProfileMenu({ user, contributions, refreshLabel, refreshPending, onRefresh }: {
  user: ShellUser
  contributions: ContributionDay[]
  refreshLabel: string | null
  refreshPending: boolean
  onRefresh: () => void
}) {
  const [open, setOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)

  return (
    <>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger className="shrink-0 rounded-full outline-none ring-ring focus-visible:ring-2" aria-label="프로필 메뉴 열기">
          <UserAvatar name={user.name} imageUrl={user.avatarUrl} className="size-9 sm:size-10" />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner align="end" sideOffset={8} className="z-50">
            <Popover.Popup className="w-[min(18rem,calc(100vw-2rem))] rounded-2xl bg-popover p-3 text-popover-foreground shadow-overlay ring-1 ring-foreground/[0.065] outline-none">
              <Popover.Title className="sr-only">내 계정</Popover.Title>
              <div className="flex items-center gap-3 px-1 py-1">
                <UserAvatar name={user.name} imageUrl={user.avatarUrl} className="size-9" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{user.name}</p>
                  <p className="truncate text-xs text-muted-foreground">@{user.handle}</p>
                </div>
              </div>
              <div className="my-3 border-y border-border py-3">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-medium">나의 잔디</span>
                  <span className="text-muted-foreground">최근 16주</span>
                </div>
                <ContributionGraph data={contributions} compact />
              </div>
              <button
                type="button"
                className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-sm font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => { setOpen(false); setAccountOpen(true) }}
              >
                <UserRound className="size-4 text-muted-foreground" aria-hidden="true" />
                마이페이지
              </button>
              <div className="mt-2 flex items-center justify-between border-t border-border pt-2 sm:hidden">
                {refreshLabel && (
                  <Button type="button" variant="ghost" size="sm" onClick={onRefresh} disabled={refreshPending} aria-label={`${refreshLabel} 새로고침`}>
                    <RefreshCw className={refreshPending ? "animate-spin" : undefined} />
                    새로고침
                  </Button>
                )}
                <ThemeToggle />
              </div>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
      <AccountDialog user={user} open={accountOpen} onOpenChange={setAccountOpen} />
    </>
  )
}

export function AppShell({ children, user, contributions, notificationInbox }: { children: React.ReactNode; user: ShellUser; contributions: ContributionDay[]; notificationInbox: StudyNotificationInbox }) {
  const [refreshPending, setRefreshPending] = useState(false)
  // 알림함과 받은 친구 요청 수. 서버가 레이아웃을 새로 그리면(탭으로 돌아올 때 등) 그 값을 따르고,
  // 벨을 열거나 알림을 읽으면 이 둘만 새로 받는다(페이지 전체를 다시 그리지 않게).
  const [seed, setSeed] = useState({ inbox: notificationInbox, pendingFriendRequestCount: user.pendingFriendRequestCount })
  const [live, setLive] = useState(seed)
  if (seed.inbox !== notificationInbox || seed.pendingFriendRequestCount !== user.pendingFriendRequestCount) {
    const next = { inbox: notificationInbox, pendingFriendRequestCount: user.pendingFriendRequestCount }
    setSeed(next)
    setLive(next)
  }
  const refreshLive = useCallback(async () => {
    try {
      const response = await authenticatedFetch("/api/notifications")
      if (!response.ok) return
      const result = await response.json() as { inbox: StudyNotificationInbox; pendingFriendRequestCount: number }
      setLive({ inbox: result.inbox, pendingFriendRequestCount: result.pendingFriendRequestCount })
    } catch {
      // 지금 보이는 값을 그대로 둔다.
    }
  }, [])
  const pathname = usePathname()
  const refreshLabel = pathname === "/"
    ? "대시보드"
    : pathname === "/friends"
      ? "친구"
      : pathname.startsWith("/study")
        ? "스터디룸"
        : pathname.startsWith("/notes")
          ? "문제"
        : pathname === "/programmers"
          ? "연동 방법"
        : null

  function refreshCurrentPage() {
    // 저장하지 않은 메모가 있으면 먼저 묻고, 확인했으면 브라우저 경고는 다시 띄우지 않는다.
    // 그래서 새로고침이 취소될 일이 없어 진행 표시는 페이지가 바뀔 때까지 그대로 둔다.
    if (!confirmLeave()) return
    allowLeave()
    setRefreshPending(true)
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => window.location.reload())
    })
  }

  return (
    // 동작 줄이기 설정이면 motion/react의 자리 이동, 크기 움직임을 끈다 (CSS 쪽은 globals.css).
    <MotionConfig reducedMotion="user">
    <ExtensionConnectionProvider accountId={user.id} devices={user.extensionDevices}>
      <div className="flex min-h-screen flex-col bg-background">
        {/* 키보드로 쓰는 사람이 위 메뉴를 다 지나지 않고 본문으로 건너뛸 수 있게 한다(Tab을 처음 누르면 보인다) */}
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-card focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:ring-2 focus:ring-ring">본문으로 건너뛰기</a>
        <header className="sticky top-0 z-30 border-b border-border/55 bg-card">
          <div className="flex h-16 items-center gap-2 px-3 sm:gap-4 sm:px-4 md:px-6 lg:px-8">
            <Link href="/" aria-label="SolveSync 대시보드" className="shrink-0 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Logo showText={false} className="sm:hidden" />
              <Logo className="hidden sm:flex" />
            </Link>
            <div className="hidden h-full lg:block">
              <NavLinks pendingFriendRequestCount={live.pendingFriendRequestCount} />
            </div>
            <div className="ml-auto flex min-w-0 items-center gap-1 sm:gap-2">
              <ExtensionConnectionMenu />
              {refreshLabel && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="hidden gap-1.5 sm:inline-flex"
                  onClick={refreshCurrentPage}
                  disabled={refreshPending}
                  aria-busy={refreshPending}
                  aria-label={`${refreshLabel} 새로고침`}
                >
                  <RefreshCw className={refreshPending ? "animate-spin" : undefined} />
                  새로고침
                </Button>
              )}
              <NotificationCenter inbox={live.inbox} onRefresh={() => void refreshLive()} />
              <div className="hidden sm:block"><ThemeToggle /></div>
              <ProfileMenu user={user} contributions={contributions} refreshLabel={refreshLabel} refreshPending={refreshPending} onRefresh={refreshCurrentPage} />
            </div>
          </div>
          <div className="border-t border-border/35 px-2 sm:px-4 lg:hidden">
            <NavLinks pendingFriendRequestCount={live.pendingFriendRequestCount} />
          </div>
        </header>

        <main id="main" tabIndex={-1} className="flex-1 px-4 py-6 outline-none md:px-6 lg:px-8">
          <div key={pathname} className="app-page-enter">{children}</div>
        </main>
        <footer className="px-4 pb-6 text-center text-xs text-muted-foreground md:px-6 lg:px-8">
          <Link href="/about" className="underline-offset-4 hover:text-foreground hover:underline">
            서비스 소개와 개인정보 처리방침
          </Link>
        </footer>
        <Suspense fallback={null}>
          <ChatDock viewerId={user.id} />
        </Suspense>
      </div>
    </ExtensionConnectionProvider>
    </MotionConfig>
  )
}
