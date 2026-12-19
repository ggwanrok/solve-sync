"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowRight, Check, Search } from "lucide-react"
import { toast } from "sonner"
import { Logo } from "@/components/logo"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { usePendingAction, useActionTransition } from "@/lib/use-pending-action"
import { safeNextPath } from "@/lib/auth-next"
import { createClient } from "@/utils/supabase/client"

export default function OnboardingPage() {
  const router = useRouter()
  const [handle, setHandle] = useState("")
  const [checkedHandle, setCheckedHandle] = useState<string | null>(null)
  const [availabilityMessage, setAvailabilityMessage] = useState("")
  const { pending: checking, start: startChecking, finish: finishChecking } = usePendingAction()
  const [pending, runSubmit] = useActionTransition()

  const normalizedHandle = handle
  const isValidHandle = /^[a-z0-9_]{3,20}$/.test(normalizedHandle)
  const isAvailable = checkedHandle === normalizedHandle

  const checkAvailability = async () => {
    if (!isValidHandle) {
      setCheckedHandle(null)
      setAvailabilityMessage("영문 소문자, 숫자, 밑줄을 사용해 3~20자로 입력해 주세요.")
      return
    }

    if (pending || !startChecking()) return
    setAvailabilityMessage("")
    try {
      const { data, error } = await createClient().rpc("is_handle_available", { desired_handle: normalizedHandle })
      if (error) throw error
      setCheckedHandle(data ? normalizedHandle : null)
      setAvailabilityMessage(data ? "사용할 수 있는 아이디예요." : "이미 사용 중인 아이디예요.")
    } catch (error) {
      setCheckedHandle(null)
      setAvailabilityMessage(error instanceof Error ? error.message : "사용 가능 여부를 확인하지 못했어요.")
    } finally {
      finishChecking()
    }
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (checking || !isAvailable) return
    runSubmit(async () => {
      try {
        const { error } = await createClient().rpc("claim_handle", { desired_handle: normalizedHandle })
        if (error) throw error
        // 초대 링크 등으로 들어왔다면 아이디를 정한 뒤 그 화면으로 간다.
        router.replace(safeNextPath(new URLSearchParams(window.location.search).get("next"), window.location.origin) ?? "/")
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "아이디를 설정하지 못했어요.")
      }
    })
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-md rounded-3xl bg-card p-7 shadow-raised ring-1 ring-foreground/[0.055] sm:p-9">
        <Logo />
        <div className="mt-8">
          <h1 className="text-2xl font-semibold tracking-[-0.035em]">사용할 아이디를 설정해 주세요</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            친구 검색에 사용하는 고유한 아이디이며, 생성 후에는 변경할 수 없어요.
          </p>
        </div>
        <form onSubmit={submit} className="mt-7 flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="handle">아이디</Label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Input
                  id="handle"
                  readOnly={checking || pending}
                  value={handle}
                  // 확정 버튼이 꺼져 있으면 브라우저가 Enter 제출을 막으므로, 확인 전 Enter는 여기서 중복 확인으로 돌린다.
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" || event.nativeEvent.isComposing || isAvailable) return
                    event.preventDefault()
                    void checkAvailability()
                  }}
                  onChange={(event) => {
                    setHandle(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))
                    setCheckedHandle(null)
                    setAvailabilityMessage("")
                  }}
                  placeholder="algo_rookie"
                  minLength={3}
                  maxLength={20}
                  required
                />
              </div>
              <Button type="button" variant="outline" onClick={checkAvailability} disabled={checking || pending || !handle} aria-busy={checking} className="gap-1.5">
                중복 확인
                <Search className="size-4" />
              </Button>
            </div>
            {/* 도움말 자리 한 칸에 확인 결과를 바꿔 끼워 아래 버튼이 밀리지 않게 한다. */}
            <p role="status" className={`flex min-h-4 items-center gap-1 text-xs ${!availabilityMessage ? "text-muted-foreground" : isAvailable ? "text-success" : "text-destructive"}`}>
              {availabilityMessage && isAvailable && <Check className="size-3.5" />}
              {availabilityMessage || "영문 소문자, 숫자, 밑줄 3~20자"}
            </p>
          </div>
          <Button type="submit" disabled={pending || !isAvailable} aria-busy={pending} className="gap-2">
            아이디 확정
            <ArrowRight className="size-4" />
          </Button>
        </form>
        {/* 로그아웃은 GET 라우트라 미리 불러오지 않게 next/link 대신 a를 쓴다. */}
        <a href="/auth/signout" className="mt-5 block text-center text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">다른 계정으로 로그인</a>
      </div>
    </main>
  )
}
