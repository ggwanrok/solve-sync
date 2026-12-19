"use client"

import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Suspense, useEffect } from "react"
import { usePendingAction } from "@/lib/use-pending-action"
import { toast } from "sonner"
import { ProblemDifficultyBadge } from "@/components/difficulty-badge"
import { Logo } from "@/components/logo"
import { MetaList } from "@/components/meta-list"
import { ThemeToggle } from "@/components/theme-toggle"
import { Button } from "@/components/ui/button"
import { PLATFORM_LABELS, type ProblemPlatform } from "@/lib/problem-platform"
import { safeNextPath } from "@/lib/auth-next"
import { createClient } from "@/utils/supabase/client"

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1Z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z" />
      <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84Z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38Z" />
    </svg>
  )
}

// 실제 풀이 기록 줄과 같은 모양의 예시. 처음 온 사람이 무엇이 쌓이는지 바로 보게 한다.
const sampleSolves: { title: string; platform: ProblemPlatform; difficulty: number | null; tier: number | null; type: string; language: string }[] = [
  { title: "두 큐 합 같게 만들기", platform: "programmers", difficulty: 2, tier: null, type: "알고리즘", language: "Python" },
  { title: "정수 삼각형", platform: "boj", difficulty: null, tier: 10, type: "알고리즘", language: "C++" },
  { title: "조건에 맞는 도서 리스트 출력하기", platform: "programmers", difficulty: 1, tier: null, type: "SQL", language: "MySQL" },
]

// /auth/callback이 실패하면 ?error=로 돌려보낸다. 이유를 버튼 아래 잡아 둔 자리에 보인다.
const CALLBACK_ERRORS: Record<string, string> = {
  missing_code: "Google 로그인이 끝나지 않았어요. 다시 시도해 주세요.",
  callback_failed: "로그인을 마치지 못했어요. 잠시 후 다시 시도해 주세요.",
}

function CallbackError() {
  const code = useSearchParams().get("error")
  return <p role="alert" className="min-h-5 text-center text-sm text-destructive">{code ? CALLBACK_ERRORS[code] ?? CALLBACK_ERRORS.callback_failed : ""}</p>
}

export default function LoginPage() {
  const { pending, start, finish } = usePendingAction()

  // Google 계정 화면에서 뒤로 돌아오면 페이지가 그대로(bfcache) 복원돼 버튼이 꺼진 채 남는다. 복원되면 다시 켠다.
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => { if (event.persisted) finish() }
    window.addEventListener("pageshow", restore)
    return () => window.removeEventListener("pageshow", restore)
  }, [finish])

  const signInWithGoogle = async () => {
    if (!start()) return
    try {
      // 로그인이 필요한 화면에서 왔으면(?next=) 로그인한 뒤 그 화면으로 돌아간다.
      const callback = new URL("/auth/callback", window.location.origin)
      const next = safeNextPath(new URLSearchParams(window.location.search).get("next"), window.location.origin)
      if (next) callback.searchParams.set("next", next)
      const { error } = await createClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: callback.toString() },
      })
      if (error) throw error
    } catch (error) {
      finish()
      toast.error(error instanceof Error ? error.message : "로그인 화면을 열지 못했어요.")
    }
  }

  return (
    <div className="flex min-h-screen bg-background">
      {/* 하는 일을 그대로 말하고, 실제 풀이 기록 모양의 예시를 보여 준다. 휴대폰에서는 숨긴다. */}
      <div className="relative hidden w-1/2 flex-col gap-14 overflow-hidden border-r border-border bg-muted/60 p-12 lg:flex">
        <Logo />
        <div className="my-auto flex max-w-md flex-col gap-10">
          <div>
            <h1 className="text-balance text-[2.5rem] font-semibold leading-[1.2] tracking-[-0.04em] xl:text-[2.75rem]">
              프로그래머스와 백준에서
              <br />
              맞은 문제가 저절로 쌓여요
            </h1>
            <p className="mt-4 text-pretty break-keep leading-relaxed text-muted-foreground">
              확장 프로그램이 정답 제출을 모으고, 친구와 스터디룸에서 매일 목표를 같이 채워요.
            </p>
          </div>
          <section aria-label="풀이 기록 예시" className="rounded-2xl bg-card p-5 shadow-raised">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold">풀이 기록</p>
              <span className="text-xs text-muted-foreground">예시 화면</span>
            </div>
            <ul className="mt-3 flex flex-col gap-3">
              {sampleSolves.map((solve) => (
                <li key={solve.title}>
                  <div className="flex min-w-0 items-center gap-2">
                    <p className="min-w-0 flex-1 truncate text-sm font-medium">{solve.title}</p>
                    <ProblemDifficultyBadge difficulty={solve.difficulty} platform={solve.platform} tier={solve.tier} />
                  </div>
                  <p className="text-xs text-muted-foreground"><MetaList items={[PLATFORM_LABELS[solve.platform], solve.type, solve.language]} /></p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      {/* Form panel */}
      <div className="flex flex-1 flex-col bg-background">
        <div className="flex items-center justify-between p-4">
          <div className="lg:hidden">
            <Logo />
          </div>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center px-6 pb-12">
          <div className="w-full max-w-sm rounded-3xl bg-card p-6 shadow-raised ring-1 ring-foreground/[0.05] sm:p-8 lg:bg-transparent lg:p-0 lg:shadow-none lg:ring-0">
            <div className="mb-8 text-center">
              {/* 넓은 화면은 왼쪽 판이 서비스를 설명한다. 좁은 화면(초대 링크를 휴대폰으로 연 경우 등)에서는 한 줄로 대신한다. */}
              <h1 className="mb-4 text-sm font-medium text-muted-foreground break-keep lg:hidden">프로그래머스와 백준에서 맞은 문제가 저절로 쌓여요</h1>
              <h2 className="text-2xl font-semibold tracking-[-0.035em]">Google 계정으로 시작해요</h2>
              <p className="mt-2 text-sm text-muted-foreground">처음이면 아이디만 정하면 바로 쓸 수 있어요.</p>
            </div>

            <div className="flex flex-col gap-3">
              <Button size="lg" className="w-full gap-2" onClick={signInWithGoogle} disabled={pending} aria-busy={pending}>
                <GoogleIcon className="size-5 rounded-full bg-white p-0.5" />
                Google로 계속하기
              </Button>
              <Suspense fallback={<p className="min-h-5" />}><CallbackError /></Suspense>
            </div>
            <p className="mt-6 text-center text-xs leading-5 text-muted-foreground">
              로그인하기 전에 개인정보 처리 내용을 확인해 주세요.
              <br />
              <Link href="/about" className="font-medium text-foreground underline underline-offset-4">
                개인정보 처리방침 보기
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
