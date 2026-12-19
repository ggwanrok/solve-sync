import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from "@/lib/auth-cookies"
import { safeNextPath } from "@/lib/auth-next"

// target에는 쿼리가 붙어 있을 수 있다(/study/abc?comment=1). URL로 풀어야 "?"가 경로로 들어가 404가 나지 않는다.
// next를 주면 ?next=로 실어 보낸다. 원래 주소의 다른 쿼리는 옮기지 않는다.
function redirectWithCookies(request: NextRequest, target: string, response: NextResponse, next?: string | null) {
  const url = new URL(target, request.url)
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

  // 서버 화면이 지금 주소를 알 수 있게 넘긴다(아이디가 없는 사람을 온보딩으로 보낼 때 돌아갈 주소).
  // 쿠키를 새로 쓴 뒤에도 같은 방법으로 만들어, 갱신된 세션 쿠키와 이 값을 함께 넘긴다. 바깥에서 온 같은 이름 헤더는 덮어쓴다.
  const pathWithQuery = `${request.nextUrl.pathname}${request.nextUrl.search}`
  const forward = () => {
    const headers = new Headers(request.headers)
    headers.set("x-pathname", pathWithQuery)
    return NextResponse.next({ request: { headers } })
  }
  let response = forward()

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = forward()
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
    // 첫 화면도 쿼리가 있으면(채팅 알림의 /?chat=…) 실어 보낸다.
    return redirectWithCookies(request, "/login", response, pathname === "/" && !search ? null : `${pathname}${search}`)
  }

  if (data?.claims && request.nextUrl.pathname === "/login") {
    const next = safeNextPath(request.nextUrl.searchParams.get("next"), request.nextUrl.origin)
    return redirectWithCookies(request, next ?? "/", response)
  }

  return response
}
