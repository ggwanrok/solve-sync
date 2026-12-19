// 로그인이 필요한 화면으로 들어왔다가 로그인한 뒤 돌아갈 주소(?next=).
// 같은 사이트 안의 화면만 받고, 로그인·인증·API·온보딩 주소는 받지 않는다(열린 리디렉션과 되돌이 막기).
const BLOCKED_PATHS = ["/login", "/auth", "/api", "/onboarding"]

export function safeNextPath(value: string | null | undefined, origin: string) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return null
  try {
    const target = new URL(value, origin)
    if (target.origin !== origin) return null
    if (BLOCKED_PATHS.some((path) => target.pathname === path || target.pathname.startsWith(`${path}/`))) return null
    return `${target.pathname}${target.search}`
  } catch {
    return null
  }
}
