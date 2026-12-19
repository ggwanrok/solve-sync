import { AppShell } from "@/components/app-shell"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { getPendingFriendRequestCount, getViewer, getViewerContributions, getViewerExtensions, getViewerProfile, getViewerStudyNotifications } from "@/lib/server/viewer"

export default async function AppGroupLayout({ children }: { children: React.ReactNode }) {
  const [{ user }, profile, extensions, pendingFriendRequestCount, contributions, notificationInbox] = await Promise.all([
    getViewer(),
    getViewerProfile(),
    getViewerExtensions(),
    getPendingFriendRequestCount(),
    getViewerContributions(),
    getViewerStudyNotifications(),
  ])
  if (!user) redirect("/login")
  // 아이디를 정한 뒤 보려던 화면(초대 링크 등)으로 돌아가게 주소를 실어 보낸다(proxy가 넘긴 x-pathname).
  if (!profile?.handle) {
    const path = (await headers()).get("x-pathname")
    redirect(path && path !== "/" ? `/onboarding?next=${encodeURIComponent(path)}` : "/onboarding")
  }

  return <AppShell user={{
    id: user.id,
    name: profile.nickname || profile.handle,
    handle: profile.handle,
    bio: profile.bio || "",
    problemMemoPromptEnabled: profile.problem_memo_prompt_enabled || false,
    avatarUrl: profile.avatar_url,
    pendingFriendRequestCount,
    extensionDevices: extensions?.map((device) => ({
      installationId: device.installation_id,
      deviceName: device.device_name,
      connectedAt: device.created_at,
      lastSeenAt: device.last_seen_at,
    })) ?? null,
  }} contributions={contributions} notificationInbox={notificationInbox}>{children}</AppShell>
}
