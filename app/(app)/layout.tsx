import { AppShell } from "@/components/app-shell"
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
  if (!profile?.handle) redirect("/onboarding")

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
