"use client"

import { CheckCircle2, Chrome, ShieldCheck, X } from "lucide-react"
import { useEffect } from "react"
import { usePendingAction } from "@/lib/use-pending-action"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { authenticatedFetch } from "@/lib/authenticated-fetch"
import { MAX_EXTENSION_CONNECTIONS } from "@/lib/extension-connect"
import { createClient } from "@/utils/supabase/client"

type ConnectRequest = {
  installationId: string
  deviceName: string
  redirectUri: string
  state: string
  codeChallenge: string
}

// signInFailed: Google 로그인을 마치지 못하고 돌아왔다(/auth/callback이 ?error=를 붙인다).
export function ExtensionConnectCard({ request, signedIn, accountLabel, signInFailed = false }: { request: ConnectRequest; signedIn: boolean; accountLabel?: string | null; signInFailed?: boolean }) {
  const { pending, start, finish } = usePendingAction()

  // Google 화면에서 뒤로 돌아오면 페이지가 그대로(bfcache) 복원돼 버튼이 꺼진 채 남는다. 복원되면 다시 켠다.
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => { if (event.persisted) finish() }
    window.addEventListener("pageshow", restore)
    return () => window.removeEventListener("pageshow", restore)
  }, [finish])

  function connectionPath() {
    const params = new URLSearchParams({
      installationId: request.installationId,
      deviceName: request.deviceName,
      redirectUri: request.redirectUri,
      state: request.state,
      codeChallenge: request.codeChallenge,
    })
    return `/extension/connect?${params.toString()}`
  }

  async function signIn() {
    if (!start()) return
    try {
      const callback = new URL("/auth/callback", window.location.origin)
      callback.searchParams.set("next", connectionPath())
      const { error } = await createClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: callback.toString() },
      })
      if (error) throw error
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "로그인 화면을 열지 못했어요.")
      finish()
    }
  }

  async function approve() {
    if (!start()) return
    try {
      const response = await authenticatedFetch("/api/extension/connect/authorize", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(request),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "기기 연결을 승인하지 못했어요.")
      window.location.replace(result.redirectUrl)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "기기 연결을 승인하지 못했어요.")
      finish()
    }
  }

  function cancel() {
    if (!start()) return
    const callback = new URL(request.redirectUri)
    callback.searchParams.set("error", "access_denied")
    callback.searchParams.set("state", request.state)
    window.location.replace(callback.toString())
  }

  return (
    <div className="w-full max-w-md rounded-3xl bg-card p-7 text-card-foreground shadow-raised ring-1 ring-foreground/[0.055]">
      <div className="flex size-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
        <Chrome className="size-6" />
      </div>
      <h1 className="mt-5 text-xl font-semibold">SolveSync 확장 프로그램 연결</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        이 기기에서 수집한 프로그래머스와 백준 풀이를 현재 SolveSync 계정에 동기화해요.
      </p>

      <div className="mt-5 rounded-2xl bg-muted/55 p-4">
        <p className="text-xs text-muted-foreground">연결할 기기</p>
        <p className="mt-1 font-medium">{request.deviceName}</p>
        <div className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span>기기마다 별도 키를 발급해요. 다른 기기의 연결에는 영향을 주지 않으며, 마이페이지에서 개별 해제할 수 있어요.</span>
        </div>
      </div>

      {signedIn ? (
        <div className="mt-5 space-y-3">
          <div className="flex items-center gap-2 text-sm text-success">
            <CheckCircle2 className="size-4" />
            {accountLabel ? `${accountLabel} 계정으로 로그인했어요.` : "SolveSync 로그인이 확인되었어요."}
          </div>
          <Button type="button" className="w-full" onClick={approve} disabled={pending} aria-busy={pending}>
            이 기기 연결 승인
          </Button>
        </div>
      ) : (
        <>
        {signInFailed && <p role="alert" className="mt-5 text-sm text-destructive">로그인을 마치지 못했어요. 다시 시도해 주세요.</p>}
        <Button type="button" className="mt-5 w-full" onClick={signIn} disabled={pending} aria-busy={pending}>
          Google로 로그인하고 연결
        </Button>
        </>
      )}
      <Button type="button" variant="ghost" className="mt-2 w-full" onClick={cancel} disabled={pending}>
        <X className="size-4" />연결 취소
      </Button>
      <p className="mt-4 text-center text-[11px] leading-relaxed text-muted-foreground">
        기기는 계정당 최대 {MAX_EXTENSION_CONNECTIONS}대까지 연결할 수 있어요. 승인 코드는 5분 동안 한 번만 사용되며, 로그인 정보는 확장 프로그램에 전달되지 않아요.
      </p>
    </div>
  )
}
