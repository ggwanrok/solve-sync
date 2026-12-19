import { NextResponse, type NextRequest } from "next/server"
import { createClient } from "@/utils/supabase/server"
import { safeNextPath } from "@/lib/auth-next"

// 실패하면 로그인 화면으로 돌려보내되, 돌아갈 주소는 들고 간다. 확장 프로그램 연결 창은 그 화면으로 바로 돌아가
// 거기서 다시 로그인할 수 있게 한다(일반 로그인 화면으로 가면 연결 창 안에 대시보드가 열린 채 막힌다).
function failureRedirect(request: NextRequest, error: string, next: string | null) {
  // 연결 화면에도 이유(?error=)를 붙여, 왜 돌아왔는지 카드에서 보여 준다.
  if (next?.startsWith("/extension/connect")) {
    const back = new URL(next, request.url)
    back.searchParams.set("error", error)
    return NextResponse.redirect(back)
  }
  const url = new URL("/login", request.url)
  url.searchParams.set("error", error)
  if (next) url.searchParams.set("next", next)
  return NextResponse.redirect(url)
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code")
  const next = safeNextPath(request.nextUrl.searchParams.get("next"), request.nextUrl.origin)

  if (!code) return failureRedirect(request, "missing_code", next)

  const supabase = await createClient()
  const { data, error } = await supabase.auth.exchangeCodeForSession(code)

  if (error || !data.user) {
    console.error("OAuth callback failed", { code: error?.code, message: error?.message })
    return failureRedirect(request, "callback_failed", next)
  }

  // 확장 프로그램 연결은 아이디가 없어도 먼저 끝낸다.
  if (next?.startsWith("/extension/connect")) return NextResponse.redirect(new URL(next, request.url))

  const { data: profile } = await supabase
    .from("profiles")
    .select("handle")
    .eq("id", data.user.id)
    .maybeSingle()

  if (profile?.handle) return NextResponse.redirect(new URL(next ?? "/", request.url))
  // 처음 온 사람은 아이디를 정한 뒤 원래 화면으로 간다.
  const onboarding = new URL("/onboarding", request.url)
  if (next) onboarding.searchParams.set("next", next)
  return NextResponse.redirect(onboarding)
}
