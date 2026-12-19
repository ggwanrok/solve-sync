import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from "@/lib/auth-cookies"
import { safeNextPath } from "@/lib/auth-next"

// next를 주면 ?next=로 실어 보낸다. 원래 주소의 다른 쿼리는 옮기지 않는다.
function redirectWithCookies(request: NextRequest, pathname: string, response: NextResponse, next?: string | null) {
  const url = request.nextUrl.clone()
  url.pathname = pathname
  url.search = ""
  if (next) url.searchParams.set("next", next)
  const redirect = NextResponse.redirect(url)
  response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie))
  return redirect
}

export async function updateSession(request: NextRequest) {
  const oauthCode = request.nextUrl.searchParams.get("code")
  if (oauthCode && request.nextUrl.pathname !== "/auth/callback") {
    const callbackUrl = request.nextUrl.clone()
    callbackUrl.pathname = "/auth/callback"
    // 로그인 뒤 돌아갈 주소가 함께 왔으면 버리지 않는다.
    const next = request.nextUrl.searchParams.get("next")
    callbackUrl.search = ""
    callbackUrl.searchParams.set("code", oauthCode)
    if (next) callbackUrl.searchParams.set("next", next)
    return NextResponse.redirect(callbackUrl)
  }

  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
        },
      },
    },
  )

  const legacyAccessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value
  const legacyRefreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value
  let { data } = await supabase.auth.getClaims()

  // 이전 버전의 이중 저장 세션은 SSR 쿠키로 한 번 이관한 뒤 제거합니다.
  if (!data?.claims && legacyAccessToken && legacyRefreshToken) {
    const { data: restored } = await supabase.auth.setSession({
      access_token: legacyAccessToken,
      refresh_token: legacyRefreshToken,
    })
    if (restored.session) ({ data } = await supabase.auth.getClaims())
  }

  if (legacyAccessToken) response.cookies.delete(ACCESS_TOKEN_COOKIE)
  if (legacyRefreshToken) response.cookies.delete(REFRESH_TOKEN_COOKIE)

  const isPublic = request.nextUrl.pathname === "/about"
    || request.nextUrl.pathname.startsWith("/login")
    || request.nextUrl.pathname.startsWith("/auth")
    || request.nextUrl.pathname === "/extension/connect"

  // API Route Handler는 자체적으로 인증하고 JSON 401을 반환하므로 proxy.ts의 matcher에서 제외한다.
  // 로그인한 뒤 원래 보려던 화면(초대받은 스터디룸, 알림으로 연 화면)으로 돌아가게 주소를 실어 보낸다.
  if (!data?.claims && !isPublic) {
    const { pathname, search } = request.nextUrl
    return redirectWithCookies(request, "/login", response, pathname === "/" ? null : `${pathname}${search}`)
  }

  if (data?.claims && request.nextUrl.pathname === "/login") {
    const next = safeNextPath(request.nextUrl.searchParams.get("next"), request.nextUrl.origin)
    return redirectWithCookies(request, next ?? "/", response)
  }

  return response
}
