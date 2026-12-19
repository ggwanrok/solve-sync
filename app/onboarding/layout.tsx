import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { safeNextPath } from "@/lib/auth-next"
import { getViewerProfile } from "@/lib/server/viewer"

// 이미 아이디를 정한 사람은 온보딩에 머물 이유가 없다. 아이디는 바꿀 수 없어서, 여기서 "확정"을 눌러도 아무 일이 없다.
// 돌아갈 주소(?next=)가 있으면 그리로, 없으면 대시보드로 보낸다.
export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  const profile = await getViewerProfile()
  if (profile?.handle) {
    const path = (await headers()).get("x-pathname") ?? ""
    const origin = "https://solvesync.local"
    redirect(safeNextPath(new URL(path || "/", origin).searchParams.get("next"), origin) ?? "/")
  }
  return children
}
