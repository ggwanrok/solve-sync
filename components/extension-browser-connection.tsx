"use client"

import { ChevronRight, CircleAlert, CircleHelp, LoaderCircle, Puzzle, RefreshCw } from "lucide-react"
import { Popover } from "@base-ui/react/popover"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  extensionBrowserStatusCopy,
  requestExtensionBrowserStatus,
  shouldRefreshOnReturn,
  type ChromeRuntime,
  type ExtensionBrowserStatus,
  type ExtensionDevice,
} from "@/lib/extension-browser-connection"
import { cn } from "@/lib/utils"

function useExtensionBrowserStatus(accountId: string, connectionVersion: string, refreshDevices: () => void) {
  const [status, setStatus] = useState<ExtensionBrowserStatus>("checking")
  const [currentInstallationId, setCurrentInstallationId] = useState<string | null>(null)
  const recheckRef = useRef<() => void>(() => {})
  const recheck = useCallback(() => recheckRef.current(), [])

  useEffect(() => {
    let cancelled = false
    let controller: AbortController | null = null
    let scheduled: ReturnType<typeof setTimeout> | undefined
    // 다른 탭이나 창으로 나간 시각. 뒤에서 열린 탭은 처음부터 나가 있던 것으로 본다.
    let leftAt = document.hasFocus() ? null : Date.now()

    // quiet이면 지난 상태를 그대로 두고 조용히 다시 확인한다. 탭으로 돌아올 때마다 "확인 중"으로 깜빡이지 않게 한다.
    const check = (refreshAccount = false, quiet = false) => {
      if (refreshAccount) refreshDevices()
      controller?.abort()
      const requestController = new AbortController()
      controller = requestController
      if (!quiet) setStatus("checking")
      const runtime = (window as Window & { chrome?: { runtime?: ChromeRuntime } }).chrome?.runtime
      return requestExtensionBrowserStatus(runtime, accountId, requestController.signal, (installationId) => {
        if (!cancelled && !requestController.signal.aborted) setCurrentInstallationId(installationId)
      })
        .then((nextStatus) => {
          if (!cancelled && !requestController.signal.aborted) setStatus(nextStatus)
        })
    }

    const schedule = (run: () => void) => {
      // Tab visibility and window focus often change together; check once for both.
      clearTimeout(scheduled)
      scheduled = setTimeout(run, 150)
    }
    const onLeave = () => {
      clearTimeout(scheduled)
      leftAt ??= Date.now()
    }
    const onReturn = () => {
      if (document.visibilityState !== "visible") return onLeave()
      schedule(() => {
        void check(shouldRefreshOnReturn(leftAt, Date.now()), true)
        leftAt = null
      })
    }
    const onOnline = () => {
      if (document.visibilityState === "visible") schedule(() => void check(true, true))
    }

    recheckRef.current = () => {
      clearTimeout(scheduled)
      void check(true)
    }
    void check()
    window.addEventListener("focus", onReturn)
    window.addEventListener("blur", onLeave)
    window.addEventListener("online", onOnline)
    document.addEventListener("visibilitychange", onReturn)
    return () => {
      cancelled = true
      controller?.abort()
      clearTimeout(scheduled)
      recheckRef.current = () => {}
      window.removeEventListener("focus", onReturn)
      window.removeEventListener("blur", onLeave)
      window.removeEventListener("online", onOnline)
      document.removeEventListener("visibilitychange", onReturn)
    }
  }, [accountId, connectionVersion, refreshDevices])

  return { status, recheck, currentInstallationId }
}

type ExtensionConnectionState = {
  devices: ExtensionDevice[] | null
  status: ExtensionBrowserStatus
  recheck: () => void
  // 이 브라우저가 이 계정에 연결돼 있을 때 그 기기의 설치 id
  currentInstallationId: string | null
}

const ExtensionConnectionContext = createContext<ExtensionConnectionState | null>(null)

export function ExtensionConnectionProvider({ accountId, devices, children }: {
  accountId: string
  devices: ExtensionDevice[] | null
  children: ReactNode
}) {
  const router = useRouter()
  // 잠시 나갔다가 탭으로 돌아오면 서버 화면을 새로 받아 기기 목록과 새 풀이를 반영한다. 문제 화면은 메모 전체(해결 코드 포함)를
  // 다시 받게 되어 무거우므로 건너뛴다(메모는 이 화면에서 쓰고 저장한다). 함수가 화면마다 바뀌면 연결 확인을
  // 처음부터 다시 하므로, 지금 주소는 부를 때 읽는다.
  const refreshDevices = useCallback(() => { if (!window.location.pathname.startsWith("/notes")) router.refresh() }, [router])
  const connectionVersion = devices?.map((device) => device.installationId).join(",") ?? "unavailable"
  const { status, recheck, currentInstallationId } = useExtensionBrowserStatus(accountId, connectionVersion, refreshDevices)

  return (
    <ExtensionConnectionContext.Provider value={{ devices, status, recheck, currentInstallationId }}>
      {children}
    </ExtensionConnectionContext.Provider>
  )
}

export function useExtensionConnection() {
  const connection = useContext(ExtensionConnectionContext)
  if (!connection) throw new Error("ExtensionConnectionProvider is required")
  return connection
}

export function ExtensionBrowserBadge({ status, showScope = true, className }: { status: ExtensionBrowserStatus; showScope?: boolean; className?: string }) {
  const copy = extensionBrowserStatusCopy[status]
  const Icon = status === "checking" ? LoaderCircle : status === "unavailable" || status === "timeout" ? CircleAlert : Puzzle

  return (
    <Badge variant="outline" className={cn("gap-1.5", className)} title={copy.description}>
      <Icon className={cn("size-3.5 shrink-0", status === "checking" && "animate-spin", status === "connected" ? "text-success" : "text-muted-foreground")} />
      {showScope ? `현재 브라우저: ${copy.label}` : copy.label}
    </Badge>
  )
}

export function ExtensionBrowserIndicator({ className }: { className?: string }) {
  const { status } = useExtensionConnection()
  const copy = extensionBrowserStatusCopy[status]
  const connected = status === "connected"
  return (
    <span role="status" className={cn("flex flex-wrap items-center gap-1.5 px-1 text-xs text-muted-foreground", className)} title={copy.description}>
      <span aria-hidden="true" className={cn("grass-dot", connected && "bg-success")} />
      <span>현재 브라우저</span>
      <span className={cn("font-medium", connected && "text-success")}>{copy.label}</span>
    </span>
  )
}

export function ExtensionConnectionMenu() {
  const { status } = useExtensionConnection()
  const [open, setOpen] = useState(false)
  const label = status === "checking"
    ? "현재 브라우저 연결 확인 중"
    : status === "connected"
      ? "현재 브라우저 연결됨"
      : "현재 브라우저 연결 안 됨"
  const shortLabel = status === "checking" ? "확인 중" : status === "connected" ? "연결됨" : "연결 안 됨"
  const dotClass = status === "checking" ? "bg-warning" : status === "connected" ? "bg-success" : "bg-destructive/80"

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      {/* 확장 프로그램을 쓸 수 없는 터치 기기(휴대폰)에서는 감지되지 않는 게 정상이라 빨간 경고를 띄우지 않는다.
          확인하는 동안에도 숨겨, 잠깐 보였다 사라지며 머리 줄이 밀리지 않게 한다. */}
      <Popover.Trigger aria-label={label} className={cn((status === "not-detected" || status === "checking") && "pointer-coarse:hidden", "inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring")}>
        <span aria-hidden="true" className={cn("grass-dot", dotClass)} />
        <span role="status" aria-live="polite">{shortLabel}</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="end" sideOffset={8} className="z-50">
          <Popover.Popup className="w-[min(18rem,calc(100vw-2rem))] rounded-2xl bg-popover p-3 text-popover-foreground shadow-overlay ring-1 ring-foreground/[0.065] outline-none">
            <Popover.Title className="sr-only">브라우저 연결 상태</Popover.Title>
            <div className="flex items-center gap-2 px-1 py-1 text-sm font-semibold">
              <span aria-hidden="true" className={cn("grass-dot", dotClass)} />
              {label}
            </div>
            <Popover.Description className="px-1 py-1 text-xs leading-relaxed text-muted-foreground">
              {extensionBrowserStatusCopy[status].description}
            </Popover.Description>
            <div className="my-2 h-px bg-border" aria-hidden="true" />
            <Link href="/programmers" onClick={() => setOpen(false)} className="flex min-h-9 items-center gap-2 rounded-lg px-2 text-xs font-medium text-foreground transition-colors hover:bg-muted">
              <CircleHelp className="size-4 text-muted-foreground" aria-hidden="true" />
              <span className="flex-1">연동 방법</span>
              <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
            </Link>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

export function ExtensionBrowserStatusPanel({ className }: { className?: string }) {
  const { status, recheck } = useExtensionConnection()
  return (
    <div className={cn("rounded-xl bg-card p-3", className)}>
      <div role="status" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">현재 브라우저</p>
          <ExtensionBrowserBadge status={status} showScope={false} />
        </div>
        {status !== "connected" && <p className="text-xs leading-relaxed text-muted-foreground">{extensionBrowserStatusCopy[status].description}</p>}
      </div>
      <Button type="button" variant="outline" size="sm" className="mt-3" onClick={recheck} disabled={status === "checking"} aria-busy={status === "checking"}>
        <RefreshCw />
        다시 확인
      </Button>
    </div>
  )
}
